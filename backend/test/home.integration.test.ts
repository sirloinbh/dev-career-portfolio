import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'the Home page texts are saved, read back, cleared, and kept apart from other settings',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const cleanUp = `DELETE FROM app_settings WHERE key LIKE 'home.%' OR key = 'home-test.secret'`;
    // One hook, so the rows are removed before the pool closes (after hooks run in the order they were added).
    t.after(async () => {
      await pool.query(cleanUp);
      await pool.end();
    });
    await pool.query(cleanUp);
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ('home-test.secret', 'private')`,
    );

    await withApi(pool, async (call) => {
      const empty = await call('/api/home');
      assert.deepEqual(empty.data, {
        headline: null,
        introduction: null,
        resume: null,
        updatedAt: null,
      });

      const saved = await call('/api/home', {
        method: 'PUT',
        body: {
          headline: ' 풀스택 엔지니어 ',
          introduction: '기업용 소프트웨어 회사에서 일했습니다.\n\n**작게 나눕니다.**',
          resume: '# 김개발\n\n## 경력',
        },
      });
      assert.equal(saved.status, 200);
      assert.equal(saved.data['headline'], '풀스택 엔지니어');
      assert.equal(saved.data['resume'], '# 김개발\n\n## 경력');
      assert.equal(typeof saved.data['updatedAt'], 'string');

      const read = await call('/api/home');
      assert.deepEqual(read.data, saved.data);
      assert.ok(!JSON.stringify(read.data).includes('private'), 'other settings stay private');

      const cleared = await call('/api/home', {
        method: 'PUT',
        body: { headline: '풀스택 엔지니어', introduction: '', resume: null },
      });
      assert.equal(cleared.data['introduction'], null);
      assert.equal(cleared.data['resume'], null);
      const { rows } = await pool.query(
        `SELECT key FROM app_settings WHERE key LIKE 'home.%' ORDER BY key`,
      );
      assert.deepEqual(rows, [{ key: 'home.headline' }]);
    });

    // The database refuses a home text the API would refuse too.
    await assert.rejects(
      pool.query(`INSERT INTO app_settings (key, value) VALUES ('home.headline', '')
                  ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`),
      /app_settings_home_text/,
    );
  },
);
