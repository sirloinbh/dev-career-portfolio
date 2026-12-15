import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { buildTheme } from '../src/theme-tokens.js';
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
