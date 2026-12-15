import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

type Result = { title: string; href: string; kind: string; snippet?: string };

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'a word from a saved skill and application finds it; % matches literally',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    await lockPortfolio(t);
    await pool.query('DELETE FROM skills');
    await pool.query('DELETE FROM applications');
    const skill = await pool.query<{ id: string }>(
      "INSERT INTO skills (name, category, proficiency, memo) VALUES ('Zq311 Rust', 'language', 3, 'systems work') RETURNING id",
    );
    const application = await pool.query<{ id: string }>(
      "INSERT INTO applications (company_name, position, status) VALUES ('Zq311 Labs', 'Backend', 'submitted') RETURNING id",
    );
    // A posting being considered (#444): found by its technology and location too, and it opens on the Postings screen.
    const posting = await pool.query<{ id: string }>(
      `INSERT INTO applications (company_name, position, status, location, technologies)
       VALUES ('Zq444 Posting', 'Frontend', 'considering', 'Pangyo', ARRAY['Vue', 'Zq444tag']) RETURNING id`,
    );
    t.after(async () => {
      await pool.query('DELETE FROM skills WHERE id = $1', [skill.rows[0]?.id]);
      await pool.query('DELETE FROM applications WHERE id = $1', [application.rows[0]?.id]);
      await pool.query('DELETE FROM applications WHERE id = $1', [posting.rows[0]?.id]);
      await pool.end();
    });
    await withApi(pool, async (call) => {
      const found = (await call('/api/search?q=ZQ311')).data['results'] as Result[];
      assert.deepEqual(found.map((r) => r.href).sort(), [
        `/applications/${application.rows[0]?.id}`,
        `/skills/${skill.rows[0]?.id}/edit`,
      ]);
      assert.equal(
        found.find((r) => r.href.startsWith('/applications'))?.snippet,
        'Application · Backend · submitted',
      );
      const both = (await call('/api/search?q=zq311%20systems')).data['results'] as Result[];
      assert.deepEqual(
        both.map((r) => r.title),
        ['Zq311 Rust'],
      );
      assert.deepEqual((await call('/api/search?q=%25')).data['results'], []);
      for (const q of ['zq444tag', 'pangyo%20zq444']) {
        const hit = (await call(`/api/search?q=${q}`)).data['results'] as Result[];
        assert.deepEqual(
          hit.map((r) => [r.href, r.snippet]),
          [[`/postings/${posting.rows[0]?.id}/edit`, 'Posting · Frontend · considering']],
        );
      }
    });
  },
);
