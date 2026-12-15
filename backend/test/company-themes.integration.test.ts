import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { buildTheme, contrastFailures, type ThemeTokens } from '../src/theme-tokens.js';
import { testDatabaseUrl, withApi } from './helpers.js';
import { expectResponse } from './standard/response.js';

const url = testDatabaseUrl();

type Theme = {
  id: number;
  applicationId: number | null;
  homepageUrl: string;
  tokens: ThemeTokens;
  sourceNotes: string[];
};

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'company themes are saved repaired, read, listed by application, updated and deleted',
  { skip: !url },
  async (t) => {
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
