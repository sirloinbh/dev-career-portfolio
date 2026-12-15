import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createAuthMiddleware } from '@sirloinbh/auth-client';
import type { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { withApi } from './helpers.js';
import { expectResponse } from './standard/response.js';

// #452: the Home page texts. GET /api/home is public; PUT /api/home needs the sign-in like every other write.

const updatedAt = new Date('2026-12-16T01:02:03.000Z');

/** A pool that answers the home read with `rows` and records every statement it gets. */
function homePool(rows: { key: string; value: string; updatedAt: Date }[]) {
  const statements: string[] = [];
  const query = async (sql: string) => {
    statements.push(sql);
    return { rows: sql.includes('FROM app_settings') ? rows : [] };
  };
  const pool = {
    query,
    connect: async () => ({ query, release: () => undefined }),
  } as unknown as Pool;
  return { pool, statements };
}

// Invalid input must be refused before any query runs.
function refusingPool() {
  const fail = async () => {
    throw new Error('validation should have stopped this request');
  };
  return { query: fail, connect: fail } as unknown as Pool;
}

// A fake shared-auth: only the cookie `sirloinbh.session_token=good` is a session.
const auth = createAuthMiddleware({
  authUrl: 'http://shared-auth-api:3110',
  fetch: async (_url, init) => {
    const cookie = (init?.['headers'] as Record<string, string> | undefined)?.['cookie'] ?? '';
    const user = { id: 'u1', email: 'me@example.com', name: 'Me', image: null };
    return {
      ok: true,
      status: 200,
      json: async () => (cookie.includes('sirloinbh.session_token=good') ? { user } : null),
    };
  },
});

test('a visitor without a session reads the Home page, and it may be indexed', async () => {
  const { pool } = homePool([
    { key: 'home.headline', value: 'Full-stack engineer', updatedAt },
    { key: 'home.resume', value: '# Name\n\n## Career', updatedAt },
  ]);
  await withApi(
    pool,
    async (call) => {
      const answer = await call('/api/home');
      assert.equal(answer.status, 200);
      assert.deepEqual(answer.data, {
        headline: 'Full-stack engineer',
        introduction: null,
        resume: '# Name\n\n## Career',
        updatedAt: '2026-12-16T01:02:03.000Z',
      });
      expectResponse(operations, 'GET /api/home', answer);
      // Unlike a share page, the Home page is not noindex (user decision 2026-12-16).
      assert.equal(answer.headers.get('x-robots-tag'), null);
      assert.equal(answer.headers.get('cache-control'), 'no-cache');
    },
    { auth },
  );
});

test('an empty Home page answers nulls', async () => {
  await withApi(homePool([]).pool, async (call) => {
    const answer = await call('/api/home');
    assert.deepEqual(answer.data, {
      headline: null,
      introduction: null,
      resume: null,
      updatedAt: null,
    });
  });
});

test('the public read asks only for the three home keys', async () => {
  const { pool, statements } = homePool([]);
  await withApi(pool, async (call) => {
    await call('/api/home');
  });
  assert.equal(statements.length, 1);
  assert.match(statements[0] ?? '', /WHERE key = ANY\(\$1::text\[\]\)/);
});

test('saving the Home page needs a session, and a visitor cannot write', async () => {
  const { pool, statements } = homePool([]);
  await withApi(
    pool,
    async (call) => {
      const body = { headline: 'x', introduction: null, resume: null };
      const anonymous = await call('/api/home', { method: 'PUT', body });
      assert.equal(anonymous.status, 401);
      for (const method of ['POST', 'DELETE', 'PATCH']) {
        assert.equal((await call('/api/home', { method, body })).status, 401, method);
      }
      assert.deepEqual(statements, [], 'nothing reached the database');

      const signedIn = await call('/api/home', {
        method: 'PUT',
        body,
        headers: { cookie: 'sirloinbh.session_token=good' },
      });
      assert.equal(signedIn.status, 200);
      expectResponse(operations, 'PUT /api/home', signedIn);
    },
    { auth },
  );
});

test('saving runs in one transaction: blank texts delete their row, others upsert', async () => {
  const { pool, statements } = homePool([]);
  await withApi(pool, async (call) => {
    const answer = await call('/api/home', {
      method: 'PUT',
      body: { headline: '  Engineer  ', introduction: '   ', resume: 'Line one\nLine two' },
    });
    assert.equal(answer.status, 200);
  });
  assert.ok(statements.length > 0);
  const writes = statements.filter((sql) => !sql.includes('SELECT'));
  assert.equal(writes[0], 'BEGIN');
  assert.match(writes[1] ?? '', /INSERT INTO app_settings/);
  assert.match(writes[2] ?? '', /DELETE FROM app_settings/);
  assert.match(writes[3] ?? '', /INSERT INTO app_settings/);
  assert.equal(writes[4], 'COMMIT');
});

test('too long or non-text values are refused with a field message', async () => {
  const cases: [unknown, string][] = [
    [{ headline: 'a'.repeat(201) }, 'One-line introduction must be at most 200 characters'],
    [{ introduction: 'a'.repeat(5001) }, 'Introduction must be at most 5000 characters'],
    [{ resume: 'a'.repeat(50001) }, 'Resume must be at most 50000 characters'],
    [{ headline: 7 }, 'One-line introduction must be text'],
    [['not', 'an', 'object'], 'Request body must be a JSON object'],
  ];
  await withApi(refusingPool(), async (call) => {
    for (const [body, message] of cases) {
      const answer = await call('/api/home', { method: 'PUT', body });
      assert.equal(answer.status, 400, message);
      assert.equal(answer.data['error'], message);
    }
  });
});

test('a line break inside the one-line introduction becomes a space', async () => {
  const values: unknown[][] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    if (sql.includes('INSERT INTO app_settings')) values.push(params);
    return { rows: [] };
  };
  const pool = {
    query,
    connect: async () => ({ query, release: () => undefined }),
  } as unknown as Pool;
  await withApi(pool, async (call) => {
    const answer = await call('/api/home', {
      method: 'PUT',
      body: { headline: 'Full-stack\r\n  engineer\nwho ships', introduction: 'Keeps\n\nbreaks' },
    });
    assert.equal(answer.status, 200);
  });
  assert.deepEqual(values, [
    ['home.headline', 'Full-stack engineer who ships'],
    ['home.introduction', 'Keeps\n\nbreaks'],
  ]);
});
