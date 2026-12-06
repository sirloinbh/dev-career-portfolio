import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { withApi } from './helpers.js';

const valid = { platform: 'github', label: 'GitHub', url: 'https://github.com/example' };

// Invalid input must be refused before any query runs.
function refusingPool() {
  return {
    query: async () => {
      throw new Error('validation should have stopped this request');
    },
  } as unknown as Pool;
}

async function expectRefused(body: unknown, message: string, method = 'POST', path = '') {
  await withApi(refusingPool(), async (call) => {
    const { status, data } = await call(`/api/branding-links${path}`, { method, body });
    assert.equal(status, 400);
    assert.equal(data['error'], message);
  });
}

test('a link that is not http or https is refused with a field message', async () => {
  const message = 'Link must start with http:// or https://';
  await expectRefused({ ...valid, url: 'javascript:alert(1)' }, message);
  await expectRefused({ ...valid, url: 'ftp://example.com' }, message);
  await expectRefused({ ...valid, url: 'https:example.com' }, message);
  await expectRefused({ ...valid, url: 'github.com/example' }, message);
  await expectRefused({ ...valid, url: 'https://exa mple.com' }, 'Link must not contain spaces');
  await expectRefused(
    { ...valid, url: 'https://' + 'a'.repeat(500) },
    'Link must be at most 500 characters',
  );
});

test('a missing or blank link is refused', async () => {
  await expectRefused({ ...valid, url: undefined }, 'Link is required');
  await expectRefused({ ...valid, url: '   ' }, 'Link is required');
  await expectRefused({ ...valid, url: null }, 'Link is required');
});

test('an unknown platform is refused and the allowed ones are listed', async () => {
  await expectRefused(
    { ...valid, platform: 'myspace' },
    'Platform must be one of linkedin, github, youtube, blog, x, instagram, other',
  );
  await expectRefused(
    { ...valid, platform: undefined },
    'Platform must be one of linkedin, github, youtube, blog, x, instagram, other',
  );
});

test('a blank or too long label is refused', async () => {
  await expectRefused({ ...valid, label: '  ' }, 'Label is required');
  await expectRefused({ ...valid, label: 'a'.repeat(61) }, 'Label must be at most 60 characters');
});

test('a bad order value is refused', async () => {
  await expectRefused({ ...valid, sortOrder: -1 }, 'Order must be 0 or more');
  await expectRefused({ ...valid, sortOrder: 1.5 }, 'Order must be a whole number');
  await expectRefused({ ...valid, sortOrder: '1' }, 'Order must be a whole number');
});

test('an id that is not a number and a non-object body are refused', async () => {
  await expectRefused(valid, 'Invalid branding link ID', 'PUT', '/abc');
  await expectRefused([valid], 'Request body must be a JSON object');
});
