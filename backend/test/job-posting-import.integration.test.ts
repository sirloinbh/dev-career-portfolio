import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { Client, Pool } from 'pg';

import { applicationInput, insertApplication } from '../src/routes/applications.js';
import { parseSheet } from '../src/routes/job-posting-import-parse.js';
import { upload } from './attachment-upload.js';
import { lockApplications, testDatabaseUrl, withApi } from './helpers.js';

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

test(
  'an imported 12/31 00:00 deadline closes at the end of 12/30, like the form (#477)',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const client = new Client({ connectionString: url });
    await client.connect();
    t.after(async () => {
      await client.query('ROLLBACK');
      await client.end();
    });
    await client.query('BEGIN');
    await client.query('LOCK TABLE applications IN ACCESS EXCLUSIVE MODE');
    await client.query('DELETE FROM applications');
    const shim = {
      query: (...args: unknown[]) =>
        (client.query as (...a: unknown[]) => unknown).apply(client, args),
    } as unknown as Pool;

    // The row goes through the same parser and the same insert as a real import.
    const parsed = parseSheet({
      sheet: '대기업',
      data: [
        ['회사', '포지션', '마감', '공고 링크'],
        ['자정회사', '백엔드', '2026-12-31 00:00', 'https://example.com/midnight'],
      ],
    });
    assert.equal(parsed.state, 'read');
    const item = parsed.state === 'read' ? parsed.rows[0] : undefined;
    assert.ok(item);
    await insertApplication(
      client,
      applicationInput.parse({ ...item.input, status: 'considering' }),
    );
    const stored = await client.query<{ deadline: string; time: string }>(
      `SELECT deadline, to_char(deadline_time, 'HH24:MI') AS time FROM applications`,
    );
    assert.deepEqual(stored.rows, [{ deadline: '2026-12-31', time: '00:00' }]);

    const closing = async (day: string, time: string) => {
      let names: string[] = [];
      await withApi(
        shim,
        async (call) => {
          const { data } = await call('/api/dashboard');
          names = (data['closingPostings'] as { companyName: string }[]).map(
            (row) => row.companyName,
          );
        },
        { today: () => day, time: () => time },
      );
      return names;
    };
    // Open through 12/30 (it closes at its end), already closed on 12/31.
    assert.deepEqual(await closing('2026-12-30', '10:00'), ['자정회사']);
    assert.deepEqual(await closing('2026-12-31', '00:00'), []);
    assert.deepEqual(await closing('2026-12-31', '10:00'), []);
  },
);
