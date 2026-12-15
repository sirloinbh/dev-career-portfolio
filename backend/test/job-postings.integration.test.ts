import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

type JobPosting = {
  id: number;
  company: string;
  deadlineDate: string | null;
  deadlineTime: string | null;
  status: string;
  minYears: number | null;
};

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'job postings are stored, listed newest first, updated and deleted',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM job_postings');

    await withApi(pool, async (call) => {
      const add = async (body: Record<string, unknown>) => {
        const response = await call('/api/job-postings', { method: 'POST', body });
        assert.equal(response.status, 201, JSON.stringify(response.data));
        return response.data['jobPosting'] as JobPosting;
      };

      // Defaults, trimmed text, blank text as NULL, technologies trimmed without repeats.
      const first = await add({
        company: '  예시기업  ',
        position: '프론트엔드 개발자',
        companyGroup: ' ',
        technologies: [' React ', 'react', '', 'TypeScript'],
      });
      assert.deepEqual(first, {
        id: first.id,
        company: '예시기업',
        companyGroup: null,
        position: '프론트엔드 개발자',
        companySize: 'unknown',
        companyKind: null,
        watch: null,
        fit: null,
        deadlineKind: 'check_posting',
        deadlineDate: null,
        deadlineTime: null,
        selectionProcess: null,
        testStatus: 'unknown',
        experience: null,
        minYears: null,
        maxYears: null,
        duties: null,
        technologies: ['React', 'TypeScript'],
        memo: null,
        location: null,
        salary: null,
        salaryMin: null,
        salaryMax: null,
        salaryTag: null,
        source: 'other',
        postingUrl: null,
        status: 'considering',
      });

      // A date deadline is a Seoul moment: no time reads back as no time, a time reads back as written.
      const dated = await add({
        company: '두번째기업',
        position: '풀스택 개발자',
        deadlineKind: 'date',
        deadlineDate: '2026-12-20',
        postingUrl: 'https://jobs.example.com/1',
      });
      assert.equal(dated.deadlineDate, '2026-12-20');
      assert.equal(dated.deadlineTime, null);
      const stored = await pool.query<{ at: string }>(
        `SELECT to_char(deadline_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI') AS at FROM job_postings WHERE id = $1`,
        [dated.id],
      );
      assert.equal(stored.rows[0]?.at, '2026-12-19T15:00');

      const list = await call('/api/job-postings');
      assert.deepEqual(
        (list.data['jobPostings'] as JobPosting[]).map((row) => row.id),
        [dated.id, first.id],
      );

      const updated = await call(`/api/job-postings/${String(dated.id)}`, {
        method: 'PUT',
        body: {
          company: '두번째기업',
          position: '풀스택 개발자',
          deadlineKind: 'date',
          deadlineDate: '2026-12-21',
          deadlineTime: '18:30',
          minYears: 3,
          maxYears: 7,
          salaryMin: 5000,
          salaryMax: 7000,
          postingUrl: 'https://jobs.example.com/1',
          status: 'skipped',
        },
      });
      assert.equal(updated.status, 200, JSON.stringify(updated.data));
      const row = updated.data['jobPosting'] as JobPosting;
      assert.equal(row.deadlineDate, '2026-12-21');
      assert.equal(row.deadlineTime, '18:30');
      assert.equal(row.status, 'skipped');
      assert.equal(row.minYears, 3);

      // Switching to a rolling posting clears the moment.
      const rolling = await call(`/api/job-postings/${String(dated.id)}`, {
        method: 'PUT',
        body: { company: '두번째기업', position: '풀스택 개발자', deadlineKind: 'rolling' },
      });
      assert.equal((rolling.data['jobPosting'] as JobPosting).deadlineDate, null);
      const cleared = await pool.query<{ deadline_at: unknown }>(
        'SELECT deadline_at FROM job_postings WHERE id = $1',
        [dated.id],
      );
      assert.equal(cleared.rows[0]?.deadline_at, null);

      const one = await call(`/api/job-postings/${String(first.id)}`);
      assert.equal((one.data['jobPosting'] as JobPosting).company, '예시기업');

      assert.equal(
        (await call(`/api/job-postings/${String(first.id)}`, { method: 'DELETE' })).status,
        204,
      );
      assert.equal((await call(`/api/job-postings/${String(first.id)}`)).status, 404);
      assert.equal(
        (await call(`/api/job-postings/${String(first.id)}`, { method: 'DELETE' })).status,
        404,
      );
    });
  },
);

test(
  'a duplicate posting link answers 409 and the database refuses a bad deadline',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM job_postings');

    await withApi(pool, async (call) => {
      const body = { company: 'A', position: 'B', postingUrl: 'https://jobs.example.com/dup' };
      assert.equal((await call('/api/job-postings', { method: 'POST', body })).status, 201);
      const again = await call('/api/job-postings', {
        method: 'POST',
        body: { ...body, company: 'C' },
      });
      assert.equal(again.status, 409);
      assert.equal(again.data['error'], 'A job posting with this link already exists');

      // Two postings without a link are fine.
      const bare = { company: 'D', position: 'E' };
      assert.equal((await call('/api/job-postings', { method: 'POST', body: bare })).status, 201);
      assert.equal((await call('/api/job-postings', { method: 'POST', body: bare })).status, 201);

      // A second writer that skips the API still follows the rules.
      await assert.rejects(
        pool.query(
          `INSERT INTO job_postings (company, position, deadline_kind) VALUES ('F', 'G', 'date')`,
        ),
        /job_postings_deadline_rule/,
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO job_postings (company, position, min_years, max_years) VALUES ('F', 'G', 5, 2)`,
        ),
        /job_postings_years_order/,
      );
    });
  },
);
