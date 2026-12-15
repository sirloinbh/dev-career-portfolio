import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { buildTheme } from '../src/theme-tokens.js';
import type { WebPageDeps } from '../src/web-page.js';
import { withApi } from './helpers.js';

// Invalid input must be refused before any query runs.
function refusingPool() {
  const refuse = async () => {
    throw new Error('validation should have stopped this request');
  };
  return { query: refuse, connect: refuse } as unknown as Pool;
}

const { tokens } = buildTheme({
  background: '#ffffff',
  foreground: '#111111',
  brand: '#0a66ff',
  radius: 8,
  density: 'normal',
  font: { name: 'Inter', generic: 'sans' },
});
const valid = { homepageUrl: 'https://example.com', tokens };

async function expectRefused(path: string, method: string, body: unknown, message: string) {
  await withApi(refusingPool(), async (call) => {
    const { status, data } = await call(path, { method, body });
    assert.equal(status, 400);
    assert.equal(data['error'], message);
  });
}

const create = (body: unknown, message: string) =>
  expectRefused('/api/company-themes', 'POST', body, message);

test('a company theme needs a web address and valid tokens', async () => {
  await create([], 'Request body must be a JSON object');
  await create({ ...valid, homepageUrl: undefined }, 'Homepage URL is required');
  await create(
    { ...valid, homepageUrl: 'javascript:alert(1)' },
    'Homepage URL must start with http:// or https://',
  );
  await create({ ...valid, tokens: undefined }, 'Theme tokens must be an object');
  await create({ ...valid, applicationId: 0 }, 'Invalid application ID');
  await create({ ...valid, sourceNotes: 'x' }, 'Send the notes (sourceNotes) as an array');
});

test('tokens that are not plain hex colours, a known font or a small radius are refused', async () => {
  await create(
    { ...valid, tokens: { ...tokens, light: { ...tokens.light, primary: 'url(https://x)' } } },
    'Colour must be a hex value like #1a2b3c',
  );
  await create({ ...valid, tokens: { ...tokens, radius: 99 } }, 'Radius must be 0 to 24 pixels');
  await create(
    { ...valid, tokens: { ...tokens, font: { name: 'Comic Sans', generic: 'sans' } } },
    'Font must be one of the supported free fonts',
  );
  await create(
    { ...valid, tokens: { ...tokens, density: 'huge' } },
    'Density must be tight, normal or loose',
  );
});

test('ids are checked on read, update and delete', async () => {
  await expectRefused('/api/company-themes/x', 'GET', undefined, 'Invalid company theme ID');
  await expectRefused(
    '/api/company-themes/1',
    'PUT',
    { ...valid, homepageUrl: '' },
    'Homepage URL is required',
  );
  await expectRefused('/api/company-themes/0', 'DELETE', undefined, 'Invalid company theme ID');
});

// POST /api/company-themes/extract (#464): the page reader's transport is a fake, so there is no network.
function bytesOf(text: string) {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}
const page = (body: string, type = 'text/html') => ({
  status: 200,
  headers: { 'content-type': type },
  body: bytesOf(body),
  destroy: () => undefined,
});
function fakeWeb(pages: Record<string, string>): WebPageDeps {
  return {
    resolve: (host) => Promise.resolve(host === 'internal.test' ? ['10.0.0.5'] : ['93.184.216.34']),
    request: ({ url }) => {
      const body = pages[url.href];
      return body === undefined
        ? Promise.reject(new Error('no such page'))
        : Promise.resolve(page(body, url.pathname.endsWith('.css') ? 'text/css' : 'text/html'));
    },
  };
}
const extract = (deps: WebPageDeps, body: unknown) =>
  withApi(
    refusingPool(),
    async (call) => {
      const { status, data } = await call('/api/company-themes/extract', { method: 'POST', body });
      state.status = status;
      state.data = data;
    },
    { webPage: { deps } },
  );
const state: { status: number; data: Record<string, unknown> } = { status: 0, data: {} };

test('extracting refuses a bad address and a private host before saving anything', async () => {
  await extract(fakeWeb({}), { homepageUrl: 'ftp://example.com' });
  assert.equal(state.status, 400);
  await extract(fakeWeb({}), { homepageUrl: 'http://internal.test/' });
  assert.equal(state.status, 400);
  assert.match(String(state.data['error']), /not allowed|private|blocked|address/i);
  await extract(fakeWeb({}), {});
  assert.equal(state.status, 400);
  assert.equal(state.data['error'], 'Homepage URL is required');
});

test('a homepage with no usable colour saves nothing and says why', async () => {
  const html = '<html><head><link rel="stylesheet" href="/a.css"></head><body>hi</body></html>';
  await extract(
    fakeWeb({ 'https://plain.test/': html, 'https://plain.test/a.css': 'body{color:#333}' }),
    {
      homepageUrl: 'https://plain.test/',
    },
  );
  assert.equal(state.status, 200);
  assert.equal(state.data['companyTheme'], null);
  assert.deepEqual(state.data['notes'], ['No usable colour found; the default theme stays']);
});

test('an unreachable page is reported with the reader status', async () => {
  await extract(fakeWeb({}), { homepageUrl: 'https://down.test/' });
  assert.equal(state.status, 502);
});
