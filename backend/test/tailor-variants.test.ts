import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { withApi } from './helpers.js';

// #460: a fake pool; validation and the project check are what is under test here.
const variantRow = {
  id: 3,
  body: '# Resume',
  coverage: [],
  createdAt: '2026-12-16T00:00:00.000Z',
  updatedAt: '2026-12-16T00:00:00.000Z',
};

function fakePool(knownProjects: number[] = [10]) {
  const writes: string[] = [];
  const pool = {
    query: (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM applications WHERE id')) {
        return Promise.resolve({ rowCount: params[0] === 7 ? 1 : 0, rows: [] });
      }
      if (sql.includes('FROM projects')) {
        const wanted = params[0] as number[];
        return Promise.resolve({
          rows: wanted.filter((id) => knownProjects.includes(id)).map((id) => ({ id })),
        });
      }
      if (sql.startsWith('INSERT') || sql.includes('UPDATE application_resume_variants')) {
        writes.push(sql);
        return Promise.resolve({ rows: [variantRow] });
      }
      if (sql.startsWith('DELETE')) return Promise.resolve({ rowCount: params[1] === 3 ? 1 : 0 });
      if (sql.includes('FROM application_resume_variants'))
        return Promise.resolve({ rows: [variantRow] });
      return Promise.reject(new Error(`unexpected query: ${sql}`));
    },
  } as unknown as Pool;
  return { pool, writes };
}

const item = {
  item: 'Node.js 3 years',
  list: 'requirements',
  status: 'covered',
  evidence: 'Built APIs at Acme',
  projectId: 10,
};
const body = {
  body: '  # Resume  ',
  coverage: [item, { item: 'Rust', list: 'preferred', status: 'not' }],
};

test('a variant is saved as a new version, listed, updated and deleted', async () => {
  const { pool, writes } = fakePool();
  await withApi(pool, async (call) => {
    const created = await call('/api/applications/7/resume-variants', { method: 'POST', body });
    assert.equal(created.status, 201);
    assert.equal((created.data['variant'] as Record<string, unknown>)['id'], 3);
    const list = await call('/api/applications/7/resume-variants');
    assert.equal(list.status, 200);
    assert.equal((list.data['variants'] as unknown[]).length, 1);
    const updated = await call('/api/applications/7/resume-variants/3', { method: 'PUT', body });
    assert.equal(updated.status, 200);
    const gone = await call('/api/applications/7/resume-variants/3', { method: 'DELETE' });
    assert.equal(gone.status, 204);
    const missing = await call('/api/applications/7/resume-variants/4', { method: 'DELETE' });
    assert.equal(missing.status, 404);
  });
  assert.equal(writes.length, 2);
});

test('a coverage item that points at an unknown project is refused', async () => {
  const { pool, writes } = fakePool([10]);
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/applications/7/resume-variants', {
      method: 'POST',
      body: { ...body, coverage: [item, { ...item, projectId: 99 }] },
    });
    assert.equal(status, 400);
    assert.equal(data['error'], 'Coverage item 2 points to a project that does not exist');
    const put = await call('/api/applications/7/resume-variants/3', {
      method: 'PUT',
      body: { ...body, coverage: [{ ...item, projectId: 99 }] },
    });
    assert.equal(put.status, 400);
  });
  assert.deepEqual(writes, []);
});

test('a not-covered item cannot carry a project or a resume line', async () => {
  const { pool } = fakePool();
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/applications/7/resume-variants', {
      method: 'POST',
      body: { ...body, coverage: [{ ...item, status: 'not' }] },
    });
    assert.equal(status, 400);
    assert.match(String(data['error']), /marked not covered/);
  });
});

test('bad input is refused with an English message, and an unknown application is a 404', async () => {
  const { pool, writes } = fakePool();
  const refuse = (payload: unknown, message: string) =>
    withApi(pool, async (call) => {
      const { status, data } = await call('/api/applications/7/resume-variants', {
        method: 'POST',
        body: payload,
      });
      assert.equal(status, 400);
      assert.equal(data['error'], message);
    });
  await refuse({ ...body, body: ' ' }, 'Resume text is required');
  await refuse(
    { ...body, body: 'x'.repeat(50_001) },
    'Resume text must be at most 50000 characters',
  );
  await refuse({ body: 'x' }, 'Send the coverage report (coverage) as an array');
  await refuse(
    { ...body, coverage: [{ ...item, status: 'maybe' }] },
    'Coverage status must be covered, partly or not',
  );
  await refuse(
    { ...body, coverage: [{ ...item, list: 'duties' }] },
    'Coverage list must be requirements or preferred',
  );
  await refuse({ ...body, coverage: [{ ...item, item: ' ' }] }, 'Coverage item text is required');
  await refuse(
    { ...body, coverage: [{ ...item, projectId: 0 }] },
    'Coverage project must be a project ID',
  );
  await refuse(
    { ...body, coverage: Array(101).fill(item) },
    'The coverage report can have at most 100 items',
  );
  await withApi(pool, async (call) => {
    const { status } = await call('/api/applications/8/resume-variants', { method: 'POST', body });
    assert.equal(status, 404);
    assert.equal((await call('/api/applications/8/resume-variants')).status, 404);
    assert.equal((await call('/api/applications/abc/resume-variants')).status, 400);
  });
  assert.deepEqual(writes, []);
});
