import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';

// project-standards#711: shared-ai calls the AI tool with a signed token; each call is checked for its scope
// and leaves one audit_log row.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
// One owner per run, so the audit rows of an earlier run on the same DB do not count.
const owner = `owner-${randomUUID()}`;
// A token names its tool ('@list' for the list) and has its own jti; the app requires both.
function token(scope: string, tool: string, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'EdDSA', typ: 'JWT' })}.${b64({ iss: 'shared-ai', aud: 'dev-career-portfolio', sub: owner, client: 'stdio', scope, tool, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${sign(null, Buffer.from(body), key).toString('base64url')}`;
}

test(
  'AI tool: list skills with scopes, signatures and audit rows',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const toolsPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const server = createApp(pool, { toolsPublicKey }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/internal/tools`;
    const call = (name: string, auth: string | null, body: unknown = {}) =>
      fetch(`${base}/${name}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(auth ? { authorization: `Bearer ${auth}` } : {}),
        },
        body: JSON.stringify(body),
      });
    const name = `AI-${randomUUID()}`;
    const {
      rows: [seeded],
    } = await pool.query<{ id: number }>(
      "INSERT INTO skills (name, category, proficiency) VALUES ($1, 'tool', 3) RETURNING id",
      [name],
    );
    try {
      const listed = await fetch(base, {
        headers: { authorization: `Bearer ${token('dev-career-portfolio:read', '@list')}` },
      });
      assert.equal(listed.status, 200);
      const { tools } = (await listed.json()) as {
        tools: { name: string; annotations: { readOnlyHint: boolean } }[];
      };
      assert.deepEqual(
        tools.map((t) => [t.name, t.annotations.readOnlyHint]),
        [
<<<<<<< HEAD
          ['today_summary', true],
=======
          ['create_application', false],
>>>>>>> origin/main
          ['list_skills', true],
          ['list_careers', true],
          ['list_educations', true],
          ['list_projects', true],
          ['list_certifications', true],
        ],
      );

      assert.equal((await call('list_skills', null)).status, 401);
      assert.equal(
        (
          await call(
            'list_skills',
            token(
              'dev-career-portfolio:read',
              'list_skills',
              generateKeyPairSync('ed25519').privateKey,
            ),
          )
        ).status,
        401,
      );
      assert.equal(
        (await call('list_skills', token('dev-career-portfolio:write', 'list_skills'))).status,
        403,
      );

      const read = await call('list_skills', token('dev-career-portfolio:read', 'list_skills'), {
        limit: 200,
      });
      assert.equal(read.status, 200);
      const { result } = (await read.json()) as { result: { id: number; name: string }[] };
      assert.equal(result.find((skill) => skill.id === seeded!.id)?.name, name);
      assert.equal(
        (
          await call('list_skills', token('dev-career-portfolio:read', 'list_skills'), {
            limit: 500,
          })
        ).status,
        400,
      );

      const rows = (
        await pool.query(
          "SELECT action,result,tool,entity,client,actor_type FROM audit_log WHERE actor_type='ai-tool' AND actor_id=$1 ORDER BY id",
          [owner],
        )
      ).rows;
      assert.deepEqual(
        rows.map((r) => [r.tool, r.action, r.result]),
        [
          ['list_skills', 'read', 'denied'],
          ['list_skills', 'read', 'ok'],
          ['list_skills', 'read', 'error'],
        ],
      );
      assert.equal(rows[1].entity, 'skill');
      assert.equal(rows[1].client, 'stdio');
    } finally {
      await pool.query('DELETE FROM skills WHERE id = $1', [seeded!.id]);
      server.close();
      await pool.end();
    }
  },
);

test(
  'AI tools are off without the shared-ai public key',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const server = createApp(pool).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    try {
      assert.equal((await fetch(`http://127.0.0.1:${address.port}/internal/tools`)).status, 404);
    } finally {
      server.close();
      await pool.end();
    }
  },
);

test(
  'AI tools: the resume read tools return seeded rows in order and respect the limit',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const toolsPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const server = createApp(pool, { toolsPublicKey }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const call = async (name: string, limit: number) =>
      (await (
        await fetch(`http://127.0.0.1:${address.port}/internal/tools/${name}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token('dev-career-portfolio:read', name)}`,
          },
          body: JSON.stringify({ limit }),
        })
      ).json()) as { result: { id: number; startDate?: string; acquiredDate?: string }[] };
    const tag = `AI-${randomUUID()}`;
    const ids: Record<string, number[]> = {};
    const seed = async (table: string, sql: string, rows: unknown[][]) => {
      ids[table] = [];
      for (const params of rows) {
        const { rows: inserted } = await pool.query<{ id: number }>(sql, params);
        ids[table]!.push(inserted[0]!.id);
      }
    };
    try {
      await seed(
        'careers',
        "INSERT INTO careers (company, employment_type, start_date) VALUES ($1, 'full_time', $2) RETURNING id",
        [
          [tag, '2001-01-01'],
          [tag, '2001-02-01'],
        ],
      );
      await seed(
        'educations',
        "INSERT INTO educations (school, degree, status, start_date) VALUES ($1, 'bachelor', 'graduated', $2) RETURNING id",
        [
          [tag, '2001-01-01'],
          [tag, '2001-02-01'],
        ],
      );
      await seed(
        'projects',
        'INSERT INTO projects (name, start_date) VALUES ($1, $2) RETURNING id',
        [
          [tag, '2001-01-01'],
          [tag, '2001-02-01'],
        ],
      );
      await seed(
        'certifications',
        'INSERT INTO certifications (name, issuer, acquired_date) VALUES ($1, $1, $2) RETURNING id',
        [
          [tag, '2001-01-01'],
          [tag, '2001-02-01'],
        ],
      );
      for (const [name, table] of [
        ['list_careers', 'careers'],
        ['list_educations', 'educations'],
        ['list_projects', 'projects'],
        ['list_certifications', 'certifications'],
      ] as const) {
        const all = (await call(name, 200)).result.filter((row) => ids[table]!.includes(row.id));
        assert.deepEqual(
          all.map((row) => row.id),
          [...ids[table]!].reverse(),
          `${name}: newest first`,
        );
        assert.equal((await call(name, 1)).result.length, 1, `${name}: limit`);
      }
    } finally {
      for (const [table, list] of Object.entries(ids)) {
        await pool.query(`DELETE FROM ${table} WHERE id = ANY($1::bigint[])`, [list]);
      }
      server.close();
      await pool.end();
    }
  },
);
