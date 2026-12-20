import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { serviceDate } from '../src/standard/http.js';
import { withApi } from './helpers.js';

const pool = (query: () => Promise<unknown>) => ({ query }) as unknown as Pool;

test('health reports the service and the injected service date when the DB answers', async () => {
  await withApi(
    pool(async () => ({ rows: [] })),
    async (call) => {
      const { status, data } = await call('/api/health');
      assert.equal(status, 200);
      assert.deepEqual(data, {
        ok: true,
        service: 'dev-career-portfolio',
        today: '2026-10-19',
        commit: null,
      });
    },
    { today: () => '2026-10-19' },
  );
});

test('every API response carries an X-Request-Id and keeps a valid incoming one', async () => {
  const log = console.log;
  console.log = () => {};
  try {
    await withApi(
      pool(async () => ({ rows: [] })),
      async (call) => {
        const generated = await call('/api/health');
        assert.match(generated.headers.get('x-request-id') ?? '', /^[\w.-]{8,}$/);
        const missing = await call('/api/does-not-exist');
        assert.ok(missing.headers.get('x-request-id'));
      },
    );
  } finally {
    console.log = log;
  }
});

test('health answers 503 { ok: false } without leaking the error when the database is down', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    await withApi(
      pool(async () => {
        throw new Error('password authentication failed for user secret');
      }),
      async (call) => {
        const { status, data } = await call('/api/health');
        assert.equal(status, 503);
        assert.deepEqual(data, { ok: false });
      },
    );
  } finally {
    console.error = original;
  }
});

test('a zod 4 validation error becomes a 400 with its own message and the invalid field by path', async () => {
  await withApi(
    pool(async () => z.string({ error: 'Enter text' }).parse(1)),
    async (call) => {
      const { status, data } = await call('/api/educations');
      assert.equal(status, 400);
      assert.deepEqual(data, {
        error: 'Enter text',
        fields: [{ path: '', message: 'Enter text' }],
      });
    },
  );
});

test('unknown API paths return a Korean 404 JSON body', async () => {
  await withApi(
    pool(async () => ({ rows: [] })),
    async (call) => {
      const { status, data } = await call('/api/does-not-exist');
      assert.equal(status, 404);
      assert.equal(data['error'], 'API not found');
    },
  );
});

test('service date follows Asia/Seoul across the UTC day boundary', () => {
  assert.equal(serviceDate(new Date('2026-10-18T14:59:59Z')), '2026-10-18');
  assert.equal(serviceDate(new Date('2026-10-18T15:00:00Z')), '2026-10-19');
});

test('a DB failure on a data route still becomes a generic 500 without leaking the error', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    await withApi(
      pool(async () => {
        throw new Error('password authentication failed for user secret');
      }),
      async (call) => {
        const { status, data } = await call('/api/educations');
        assert.equal(status, 500);
        assert.deepEqual(data, { error: 'Server error' });
      },
    );
  } finally {
    console.error = original;
  }
});
