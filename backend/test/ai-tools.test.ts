import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';

// #302: the resume read tools run the route's list query with the `limit` input. A fake pool records the query.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(tool: string) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'EdDSA', typ: 'JWT' })}.${b64({ iss: 'shared-ai', aud: 'dev-career-portfolio', sub: 'owner', client: 'stdio', scope: 'dev-career-portfolio:read', tool, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${sign(null, Buffer.from(body), privateKey).toString('base64url')}`;
}

const cases = [
  ['list_careers', 'FROM careers', 'start_date DESC, careers.id DESC'],
  ['list_educations', 'FROM educations', 'start_date DESC, educations.id DESC'],
  ['list_projects', 'FROM projects', 'start_date DESC, projects.id DESC'],
  ['list_certifications', 'FROM certifications', 'acquired_date DESC, certifications.id DESC'],
] as const;

test('the resume read tools list rows in the route order and pass the limit', async () => {
  const calls: { sql: string; params: unknown[] }[] = [];
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return { rows: [{ id: 1 }] };
    },
  } as unknown as Pool;
  const toolsPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const server = createApp(pool, { toolsPublicKey }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const call = (name: string, body: unknown) =>
    fetch(`http://127.0.0.1:${address.port}/internal/tools/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token(name)}` },
      body: JSON.stringify(body),
    });
  try {
    for (const [name, from, order] of cases) {
      calls.length = 0;
      const response = await call(name, { limit: 7 });
      assert.equal(response.status, 200, name);
      assert.deepEqual(await response.json(), { result: [{ id: 1 }] });
      const query = calls.find((c) => c.sql.includes(from));
      assert.ok(query, `${name} queries its table`);
      assert.ok(query.sql.includes(order), `${name} keeps the route order`);
      assert.deepEqual(query.params, [7]);
      assert.equal((await call(name, { limit: 201 })).status, 400, `${name} rejects limit 201`);
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
