import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { Pool } from 'pg';

import { upload } from './attachment-upload.js';
import { lockApplications, testDatabaseUrl } from './helpers.js';

const url = testDatabaseUrl();
const sample = readFileSync(new URL('./fixtures/postings-sample.xlsx', import.meta.url));

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'the import saves valid rows as considering applications once, and skips what is saved',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM applications');

    const first = await upload(pool, '/api/job-posting-import?commit=true', {
      name: '공고.xlsx',
      bytes: sample,
    });
    assert.equal(first.status, 200);
    assert.equal(first.data['imported'], 6);

    const { rows } = await pool.query<{
      company_name: string;
      status: string;
      company_size: string;
    }>('SELECT company_name, status, company_size FROM applications ORDER BY id');
    assert.equal(rows.length, 6);
    assert.ok(rows.every((row) => row.status === 'considering'));
    assert.equal(rows.find((row) => row.company_name === '예시전자')?.company_size, 'large');
    // Every row has the first line of its status history.
    const history = await pool.query('SELECT 1 FROM application_status_history');
    assert.equal(history.rowCount, 6);

    // The same file again: nothing new, every posting is a duplicate.
    const again = await upload(pool, '/api/job-posting-import?commit=true', {
      name: '공고.xlsx',
      bytes: sample,
    });
    assert.equal(again.status, 200);
    assert.equal(again.data['imported'], 0);
    assert.deepEqual(again.data['totals'], {
      importable: 0,
      duplicates: 7,
      errors: 1,
      warnings: 1,
    });
    assert.equal((await pool.query('SELECT 1 FROM applications')).rowCount, 6);
  },
);
