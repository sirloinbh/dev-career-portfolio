import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';

// news-digest#19: a job-posting reader saves a posting as an application draft through the create_application tool.
// A fake pool answers by SQL text, so no database is needed; the real rows are in the integration test below.
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(scope: string) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'EdDSA', typ: 'JWT' })}.${b64({ iss: 'shared-ai', aud: 'dev-career-portfolio', sub: 'owner', client: 'service:news-digest', scope, tool: 'create_application', jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${sign(null, Buffer.from(body), privateKey).toString('base64url')}`;
}

function fakePool(existing: Record<string, unknown> | null) {
  const sql: { text: string; params: unknown[] }[] = [];
  const query = (text: string, params: unknown[] = []) => {
    sql.push({ text, params });
    if (text.includes('FROM applications WHERE posting_url'))
      return Promise.resolve({ rows: existing ? [existing] : [] });
    if (text.includes('INSERT INTO applications'))
      return Promise.resolve({
        rows: [
          {
            id: 7,
            companyName: params[0],
            position: params[1],
            postingUrl: params[2],
            deadline: params[3],
            status: params[4],
            memo: params[5],
          },
        ],
      });
    return Promise.resolve({ rows: [] });
  };
  const pool = { query, connect: () => Promise.resolve({ query, release: () => undefined }) };
  return { pool: pool as unknown as Pool, sql };
}

async function run(
  existing: Record<string, unknown> | null,
  scope: string,
  body: unknown,
): Promise<{ status: number; json: unknown; sql: { text: string; params: unknown[] }[] }> {
  const { pool, sql } = fakePool(existing);
  const toolsPublicKey = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const server = createApp(pool, { toolsPublicKey }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/internal/tools/create_application`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token(scope)}` },
        body: JSON.stringify(body),
      },
    );
    return { status: response.status, json: await response.json(), sql };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

const posting = {
  companyName: 'Example Corp',
  position: 'Backend developer',
  postingUrl: 'https://example.com/jobs/1',
  deadline: '2026-12-31',
};

test('create_application adds a draft with its history row and an audit row', async () => {
  const { status, json, sql } = await run(null, 'dev-career-portfolio:write', posting);
  assert.equal(status, 200);
  const { result } = json as {
    result: { application: { id: number; status: string }; duplicate: boolean };
  };
  assert.equal(result.duplicate, false);
  assert.equal(result.application.id, 7);
  assert.equal(result.application.status, 'drafting');
  const insert = sql.find((s) => s.text.includes('INSERT INTO applications'));
  assert.deepEqual(insert?.params, [
    'Example Corp',
    'Backend developer',
    'https://example.com/jobs/1',
    '2026-12-31',
    'drafting',
    null,
  ]);
  assert.ok(sql.some((s) => s.text.includes('INSERT INTO application_status_history')));
  assert.ok(sql.some((s) => s.text.includes('INSERT INTO audit_log')));
  assert.ok(sql.some((s) => s.text === 'COMMIT'));
});

test('the same posting link is saved once: the existing application comes back', async () => {
  const existing = { id: 3, companyName: 'Example Corp', status: 'submitted' };
  const { status, json, sql } = await run(existing, 'dev-career-portfolio:write', posting);
  assert.equal(status, 200);
  assert.deepEqual(json, { result: { application: existing, duplicate: true } });
  assert.equal(
    sql.some((s) => s.text.includes('INSERT INTO applications')),
    false,
  );
});

test('create_application needs the write scope and a valid company name', async () => {
  assert.equal((await run(null, 'dev-career-portfolio:read', posting)).status, 403);
  const invalid = await run(null, 'dev-career-portfolio:write', { ...posting, companyName: '' });
  assert.equal(invalid.status, 400);
  assert.equal(
    invalid.sql.some((s) => s.text.includes('INSERT INTO applications')),
    false,
  );
});
