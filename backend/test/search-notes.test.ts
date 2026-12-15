import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { withApi } from './helpers.js';

// Invalid input must be refused before any query runs or any connection is taken.
function refusingPool() {
  const refuse = async () => {
    throw new Error('validation should have stopped this request');
  };
  return { query: refuse, connect: refuse } as unknown as Pool;
}

const valid = { date: '2026-12-01', title: 'First round', followUps: [] };

async function expectRefused(path: string, method: string, body: unknown, message: string) {
  await withApi(refusingPool(), async (call) => {
    const { status, data } = await call(path, { method, body });
    assert.equal(status, 400);
    assert.equal(data['error'], message);
  });
}

const create = (body: unknown, message: string) =>
  expectRefused('/api/search-notes', 'POST', body, message);

test('a search note needs a real date and a title', async () => {
  await create([], 'Request body must be a JSON object');
  await create({ ...valid, date: '2026-02-30' }, 'Date must be a date in YYYY-MM-DD format');
  await create({ ...valid, date: undefined }, 'Date must be a date in YYYY-MM-DD format');
  await create({ ...valid, title: '  ' }, 'Title is required');
  await create({ ...valid, title: 'x'.repeat(121) }, 'Title must be at most 120 characters');
  await create({ ...valid, body: 'x'.repeat(10_001) }, 'Body must be at most 10000 characters');
});

test('follow-ups need text, a true or false done flag and no repeated id', async () => {
  await create({ ...valid, followUps: 'x' }, 'Send the follow-up list (followUps) as an array');
  await create({ ...valid, followUps: [{ text: ' ' }] }, 'Follow-up is required');
  await create(
    { ...valid, followUps: [{ text: 'x'.repeat(301) }] },
    'Follow-up must be at most 300 characters',
  );
  await create({ ...valid, followUps: [{ text: 'a', done: 'yes' }] }, 'Done must be true or false');
  await create(
    {
      ...valid,
      followUps: [
        { id: 1, text: 'a' },
        { id: 1, text: 'b' },
      ],
    },
    'The same follow-up appears twice',
  );
  await create(
    { ...valid, followUps: Array.from({ length: 31 }, () => ({ text: 'a' })) },
    'A note can have at most 30 follow-ups',
  );
});

test('an update and a tick are validated, and the ids must be valid', async () => {
  await expectRefused('/api/search-notes/1', 'PUT', { ...valid, title: '' }, 'Title is required');
  await expectRefused('/api/search-notes/x', 'PUT', valid, 'Invalid search note ID');
  await expectRefused(
    '/api/search-notes/1/follow-ups/2',
    'PATCH',
    { done: 'yes' },
    'Done must be true or false',
  );
  await expectRefused(
    '/api/search-notes/1/follow-ups/0',
    'PATCH',
    { done: true },
    'Invalid follow-up ID',
  );
  await expectRefused('/api/search-notes/0', 'DELETE', undefined, 'Invalid search note ID');
});
