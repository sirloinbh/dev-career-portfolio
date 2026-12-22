import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import type express from 'express';
import { Client, Pool } from 'pg';

import { dbIsolated } from '../src/user-scope.js';
import { lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};
const as = (id: string) => ({ 'x-test-user': id });

// Tables that stay shared on purpose: the Level module (a central module, the owner's alone in the API) and the
// migration bookkeeping.
const shared = [
  'schema_migrations',
  'goal_settings',
  'goal_metrics',
  'goal_links',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
];

// #353 and project-standards#1321: with the database role that row-level security applies to, one user cannot read,
// change or export another user's rows. Needs a test DB where this role may create roles.
test(
  'one user cannot reach another user’s rows, and a non-owner is refused while the role skips row-level security',
  { skip: !url },
  async (t) => {
    await lockPortfolio(t);
    const role = `ul_${String(process.pid)}`;
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role}`);
    await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    const roleUrl = new URL(url ?? '');
    roleUrl.username = role;
    roleUrl.password = 'pw';
    const rolePool = new Pool({ connectionString: roleUrl.toString() });
    const ownerPool = new Pool({ connectionString: url });
    const token = 'U'.repeat(43);
    t.after(async () => {
      await ownerPool.query(`DELETE FROM share_links WHERE user_id IN ('user-a', 'user-b')`);
      await ownerPool.query(`DELETE FROM projects WHERE user_id IN ('user-a', 'user-b')`);
      await ownerPool.query(`DELETE FROM skills WHERE user_id IN ('user-a', 'user-b')`);
      await rolePool.end();
      await ownerPool.end();
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
      await admin.end();
    });

    assert.equal(await dbIsolated(rolePool), true);
    assert.equal(await dbIsolated(ownerPool), false);

    // Every table is shared on purpose or has a user_id with a forced policy.
    const { rows: tables } = await ownerPool.query<{
      name: string;
      scoped: boolean;
      forced: boolean;
    }>(
      `SELECT c.relname AS name,
              EXISTS (SELECT 1 FROM information_schema.columns k
                      WHERE k.table_schema = 'public' AND k.table_name = c.relname AND k.column_name = 'user_id') AS scoped,
              c.relforcerowsecurity AS forced
       FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`,
    );
    for (const table of tables) {
      if (shared.includes(table.name)) assert.equal(table.scoped, false, `${table.name} is shared`);
      else
        assert.deepEqual(
          [table.scoped, table.forced],
          [true, true],
          `${table.name} must be scoped`,
        );
    }

    // Rows of user A, written as user A. The share link is A's, and names A's project.
    const client = await rolePool.connect();
    let projectId = 0;
    try {
      await client.query(`SELECT set_config('app.user_id', 'user-a', false)`);
      await client.query(
        `INSERT INTO skills (name, category, proficiency) VALUES ('A-only-skill', 'tool', 3)`,
      );
      const project = await client.query<{ id: number }>(
        `INSERT INTO projects (name, start_date, summary) VALUES ('A-only-project', '2024-01-01', 'visible') RETURNING id`,
      );
      projectId = project.rows[0]?.id ?? 0;
      await client.query(
        `INSERT INTO share_links (token_hash, label, items) VALUES ($1, 'a-link', $2::jsonb)`,
        [
          createHash('sha256').update(token).digest('hex'),
          JSON.stringify({ projects: [projectId] }),
        ],
      );
    } finally {
      await client.query('RESET app.user_id');
      client.release();
    }

    // Isolated database: every user is let in and sees only their own rows.
    const access = { ownerUserId: 'owner', isolated: true };
    await withApi(
      rolePool,
      async (call) => {
        const a = await call('/api/skills', { headers: as('user-a') });
        assert.equal(a.status, 200);
        assert.match(JSON.stringify(a.data), /A-only-skill/);
        const b = await call('/api/skills', { headers: as('user-b') });
        assert.equal(b.status, 200);
        assert.doesNotMatch(JSON.stringify(b.data), /A-only-skill/);
        assert.doesNotMatch(
          JSON.stringify((await call('/api/projects', { headers: as('user-b') })).data),
          /A-only-project/,
        );
        // B cannot change or delete A's project.
        assert.equal(
          (
            await call(`/api/projects/${String(projectId)}`, {
              method: 'DELETE',
              headers: as('user-b'),
            })
          ).status,
          404,
        );
        // The export of B holds none of A's rows; the export of A holds them.
        const exportOfB = await call('/api/data/export', { headers: as('user-b') });
        assert.equal(exportOfB.status, 200);
        assert.doesNotMatch(JSON.stringify(exportOfB.data), /A-only/);
        assert.doesNotMatch(JSON.stringify(exportOfB.data), /user_id/);
        assert.match(
          JSON.stringify((await call('/api/data/export', { headers: as('user-a') })).data),
          /A-only-skill/,
        );
        // The Level menu, the whole-file import and the Cert Manager import are the owner's alone.
        for (const [path, method] of [
          ['/api/level', 'GET'],
          ['/api/data/import', 'POST'],
          ['/api/certifications/import-cert-manager', 'POST'],
        ] as const) {
          assert.equal((await call(path, { method, headers: as('user-b') })).status, 403, path);
        }
        // A visitor with the link, and no session, sees A's shared project and nothing else of A's.
        const shared = await call(`/api/share/${token}`);
        assert.equal(shared.status, 200);
        assert.match(JSON.stringify(shared.data), /A-only-project/);
        assert.doesNotMatch(JSON.stringify(shared.data), /A-only-skill/);
        assert.equal((await call(`/api/share/${'V'.repeat(43)}`)).status, 404);
      },
      { auth: asHeader, access },
    );

    // The role skips row-level security (today's deploy): only the owner is let in.
    const open = { ownerUserId: 'owner', isolated: false };
    await withApi(
      ownerPool,
      async (call) => {
        assert.equal((await call('/api/skills', { headers: as('user-a') })).status, 403);
        assert.equal((await call('/api/skills', { headers: as('owner') })).status, 200);
        assert.equal((await call('/api/health', { headers: as('owner') })).status, 200);
      },
      { auth: asHeader, access: open },
    );
  },
);
