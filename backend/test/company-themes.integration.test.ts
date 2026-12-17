import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { buildTheme, contrastFailures, type ThemeTokens } from '../src/theme-tokens.js';
import type { WebPageDeps } from '../src/web-page.js';
import { lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';
import { expectResponse } from './standard/response.js';

const url = testDatabaseUrl();

type Theme = {
  id: number;
  applicationId: number | null;
  homepageUrl: string;
  tokens: ThemeTokens;
  extractedTokens: ThemeTokens | null;
  sourceNotes: string[];
};

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'company themes are saved repaired, read, listed by application, updated and deleted',
  { skip: !url },
  async (t) => {
    // This test empties company_themes, so it takes the same lock as the share-link tests that read a theme (#466).
    await lockPortfolio(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM company_themes');

    const { tokens } = buildTheme({
      background: '#ffffff',
      foreground: '#111111',
      brand: '#0a66ff',
      radius: 8,
      density: 'normal',
      font: { name: 'Inter', generic: 'sans' },
    });
    // A hand edit that breaks the contrast rule is repaired on save.
    const edited = { ...tokens, light: { ...tokens.light, mutedForeground: '#f0f0f0' } };

    await withApi(pool, async (call) => {
      const created = await call('/api/company-themes', {
        method: 'POST',
        body: {
          homepageUrl: ' https://acme.example.com ',
          tokens: edited,
          sourceNotes: ['by hand'],
        },
      });
      expectResponse(operations, 'POST /api/company-themes', created);
      assert.equal(created.status, 201);
      const theme = created.data['companyTheme'] as Theme;
      assert.equal(theme.homepageUrl, 'https://acme.example.com');
      assert.deepEqual(contrastFailures(theme.tokens), []);
      assert.notEqual(theme.tokens.light.mutedForeground, '#f0f0f0');
      // A theme made by hand has nothing to reset to.
      assert.equal(theme.extractedTokens, null);
      assert.deepEqual(
        (created.data['adjustments'] as { token: string }[]).map((a) => a.token),
        ['mutedForeground'],
      );

      const read = await call(`/api/company-themes/${String(theme.id)}`);
      expectResponse(operations, 'GET /api/company-themes/:id', read);
      assert.deepEqual((read.data['companyTheme'] as Theme).sourceNotes, ['by hand']);

      const missing = await call('/api/company-themes', {
        method: 'POST',
        body: { homepageUrl: 'https://x.example.com', tokens, applicationId: 999_999_999 },
      });
      assert.equal(missing.status, 404);
      assert.equal(missing.data['error'], 'Application not found');

      const updated = await call(`/api/company-themes/${String(theme.id)}`, {
        method: 'PUT',
        body: { homepageUrl: 'https://acme.example.com/about', tokens, sourceNotes: [] },
      });
      expectResponse(operations, 'PUT /api/company-themes/:id', updated);
      assert.equal(
        (updated.data['companyTheme'] as Theme).homepageUrl,
        'https://acme.example.com/about',
      );

      const listed = await call('/api/company-themes');
      expectResponse(operations, 'GET /api/company-themes', listed);
      assert.equal((listed.data['companyThemes'] as Theme[]).length, 1);
      const none = await call('/api/company-themes?applicationId=999999999');
      assert.deepEqual(none.data['companyThemes'], []);

      assert.equal(
        (await call(`/api/company-themes/${String(theme.id)}`, { method: 'DELETE' })).status,
        204,
      );
      assert.equal((await call(`/api/company-themes/${String(theme.id)}`)).status, 404);
      assert.equal(
        (
          await call(`/api/company-themes/${String(theme.id)}`, {
            method: 'PUT',
            body: { homepageUrl: 'https://a.example.com', tokens },
          })
        ).status,
        404,
      );
    });
  },
);

test('extracting a homepage saves a theme from its colours', { skip: !url }, async (t) => {
  const pool = new Pool({ connectionString: url });
  t.after(() => pool.end());
  await pool.query('DELETE FROM company_themes');
  const pages: Record<string, string> = {
    'https://acme.test/':
      '<html><head><meta name="theme-color" content="#0a66ff"><link rel="stylesheet" href="/s.css"></head><body>Acme</body></html>',
    'https://acme.test/s.css':
      'body{background:#fff;color:#1a1a1a} .btn{border-radius:6px;background:#0a66ff}',
  };
  const deps: WebPageDeps = {
    resolve: () => Promise.resolve(['93.184.216.34']),
    request: ({ url: target }) => {
      const body = pages[target.href];
      if (body === undefined) return Promise.reject(new Error('no such page'));
      return Promise.resolve({
        status: 200,
        headers: { 'content-type': target.pathname.endsWith('.css') ? 'text/css' : 'text/html' },
        body: (async function* () {
          yield new TextEncoder().encode(body);
        })(),
        destroy: () => undefined,
      });
    },
  };
  await withApi(
    pool,
    async (call) => {
      const done = await call('/api/company-themes/extract', {
        method: 'POST',
        body: { homepageUrl: 'https://acme.test/' },
      });
      expectResponse(operations, 'POST /api/company-themes/extract', done);
      assert.equal(done.status, 200);
      const theme = done.data['companyTheme'] as Theme;
      assert.equal(theme.homepageUrl, 'https://acme.test/');
      assert.equal(theme.tokens.light.primary, '#0a66ff');
      assert.equal(theme.tokens.radius, 6);
      assert.deepEqual(contrastFailures(theme.tokens), []);
      assert.ok(theme.sourceNotes.includes('Brand colour from the theme-color meta tag'));
      // The first reading is kept: a later edit changes `tokens` and leaves `extractedTokens` alone.
      assert.deepEqual(theme.extractedTokens, theme.tokens);
      const edited = { ...theme.tokens, radius: 0 };
      const saved = await call(`/api/company-themes/${String(theme.id)}`, {
        method: 'PUT',
        body: { homepageUrl: theme.homepageUrl, tokens: edited },
      });
      assert.equal(saved.status, 200);
      const after = saved.data['companyTheme'] as Theme;
      assert.equal(after.tokens.radius, 0);
      assert.equal(after.extractedTokens?.radius, 6);
      const missing = await call('/api/company-themes/extract', {
        method: 'POST',
        body: { homepageUrl: 'https://acme.test/', applicationId: 999_999_999 },
      });
      assert.equal(missing.status, 404);
      assert.equal((await pool.query('SELECT 1 FROM company_themes')).rowCount, 1);
    },
    { webPage: { deps } },
  );
});

test('extracting reads colours from inline style blocks (#483)', { skip: !url }, async (t) => {
  const pool = new Pool({ connectionString: url });
  t.after(() => pool.end());
  await pool.query('DELETE FROM company_themes');
  const html =
    '<html><head><style>body{background:#fff;color:#1a1a1a} .btn{border-radius:6px;background:#0a66ff}</style></head><body>Acme</body></html>';
  const deps: WebPageDeps = {
    resolve: () => Promise.resolve(['93.184.216.34']),
    request: () =>
      Promise.resolve({
        status: 200,
        headers: { 'content-type': 'text/html' },
        body: (async function* () {
          yield new TextEncoder().encode(html);
        })(),
        destroy: () => undefined,
      }),
  };
  await withApi(
    pool,
    async (call) => {
      const done = await call('/api/company-themes/extract', {
        method: 'POST',
        body: { homepageUrl: 'https://inline.test/' },
      });
      assert.equal(done.status, 200);
      const theme = done.data['companyTheme'] as Theme;
      assert.equal(theme.tokens.light.primary, '#0a66ff');
      assert.equal(theme.tokens.radius, 6);
    },
    { webPage: { deps } },
  );
});
