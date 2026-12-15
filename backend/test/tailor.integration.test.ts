import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { lockApplications, testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'posting requirements are saved per application, replaced on a second save, and removed with the application',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM applications');
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO applications (company_name, position, posting_url, status)
       VALUES ('Acme', 'Backend', 'https://example.com/tailor-test', 'drafting') RETURNING id`,
    );
    const id = rows[0]?.id ?? 0;
    await withApi(pool, async (call) => {
      const first = await call(`/api/applications/${String(id)}/tailoring`);
      assert.equal(first.status, 200);
      assert.equal(first.data['tailoring'], null);
      assert.equal(first.data['postingUrl'], 'https://example.com/tailor-test');

      const body = {
        source: 'fetched',
        postingText: '지원요건: Node.js 3년',
        requirements: ['Node.js 3년'],
        preferred: ['AWS'],
        duties: [],
        fetchedAt: '2026-12-16T01:00:00.000Z',
      };
      const saved = await call(`/api/applications/${String(id)}/tailoring`, {
        method: 'PUT',
        body,
      });
      assert.equal(saved.status, 200);
      const again = await call(`/api/applications/${String(id)}/tailoring`, {
        method: 'PUT',
        body: { ...body, requirements: ['Node.js 5년'], duties: ['API 개발'] },
      });
      assert.equal(again.status, 200);
      const read = await call(`/api/applications/${String(id)}/tailoring`);
      const tailoring = read.data['tailoring'] as Record<string, unknown>;
      assert.deepEqual(tailoring['requirements'], ['Node.js 5년']);
      assert.deepEqual(tailoring['duties'], ['API 개발']);
      assert.deepEqual(tailoring['preferred'], ['AWS']);
      assert.equal(tailoring['source'], 'fetched');
      assert.equal((await pool.query('SELECT 1 FROM application_tailoring')).rowCount, 1);

      await pool.query('DELETE FROM applications WHERE id = $1', [id]);
      assert.equal((await pool.query('SELECT 1 FROM application_tailoring')).rowCount, 0);
    });
  },
);
