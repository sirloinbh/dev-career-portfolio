import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { lockApplications, lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'resume variants keep several versions newest first, refuse an unknown project, and go with the application',
  { skip: !url },
  async (t) => {
    // Same order as the other tests that take both locks: portfolio first.
    await lockPortfolio(t);
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    await pool.query('DELETE FROM applications');
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO applications (company_name, position, status) VALUES ('Acme', 'Backend', 'drafting') RETURNING id`,
    );
    const id = rows[0]?.id ?? 0;
    const project = await pool.query<{ id: number }>(
      `INSERT INTO projects (name, start_date) VALUES ('Variant test project', '2024-01-01') RETURNING id`,
    );
    const projectId = project.rows[0]?.id ?? 0;
    t.after(() => pool.query('DELETE FROM projects WHERE id = $1', [projectId]));
    // Registered last, so it runs after the project cleanup above.
    t.after(() => pool.end());
    const base = `/api/applications/${String(id)}/resume-variants`;
    await withApi(pool, async (call) => {
      const covered = {
        item: 'Node.js',
        list: 'requirements',
        status: 'covered',
        evidence: '라인',
        projectId,
      };
      const first = await call(base, {
        method: 'POST',
        body: { body: '# 첫 번째', coverage: [covered] },
      });
      assert.equal(first.status, 201, JSON.stringify(first.data));
      const second = await call(base, { method: 'POST', body: { body: '# Second', coverage: [] } });
      assert.equal(second.status, 201);
      const secondId = (second.data['variant'] as { id: number }).id;

      const list = await call(base);
      const variants = list.data['variants'] as { id: number; body: string }[];
      assert.deepEqual(
        variants.map((v) => v.body),
        ['# Second', '# 첫 번째'],
      );

      const refused = await call(base, {
        method: 'POST',
        body: { body: 'x', coverage: [{ ...covered, projectId: 2_000_000_000 }] },
      });
      assert.equal(refused.status, 400);

      const edited = await call(`${base}/${String(secondId)}`, {
        method: 'PUT',
        body: { body: '# Edited', coverage: [] },
      });
      assert.equal(edited.status, 200);
      assert.equal((edited.data['variant'] as { body: string }).body, '# Edited');
      // A variant of another application is not reachable through this one.
      assert.equal(
        (
          await call(`/api/applications/${String(id + 1)}/resume-variants/${String(secondId)}`, {
            method: 'DELETE',
          })
        ).status,
        404,
      );
      assert.equal((await call(`${base}/${String(secondId)}`, { method: 'DELETE' })).status, 204);
      assert.equal((await call(base)).data['variants'] instanceof Array, true);

      await pool.query('DELETE FROM applications WHERE id = $1', [id]);
      assert.equal((await pool.query('SELECT 1 FROM application_resume_variants')).rowCount, 0);
    });
  },
);
