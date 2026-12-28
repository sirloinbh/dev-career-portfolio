import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RequestHandler } from 'express';
import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { createCertManagerClient } from '../src/cert-manager-client.js';
import { askAi } from '../src/tailor-ai.js';
import { toolsAsCaller } from '../src/user-scope.js';
import { listenForFetch } from './helpers.js';

// #546: every shared-ai service call names the user it is for. shared-ai is a stubbed fetch; no database is read.
const noDb = { query: () => Promise.reject(new Error('no database')) } as unknown as Pool;
const signedIn: RequestHandler = (req, _res, next) => {
  (req as { user?: unknown }).user = { id: 'user-1' };
  next();
};

function recorder() {
  const bodies: Record<string, unknown>[] = [];
  const fetchStub = (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string) as Record<string, unknown>);
    return Promise.resolve(new Response('data: {"type":"done"}\n\n'));
  };
  return { bodies, fetchStub };
}

test('the AI draft and the Cert Manager import send the signed-in user as actingUser', async () => {
  const { bodies, fetchStub } = recorder();
  const service = { baseUrl: 'http://ai', token: 't', fetch: fetchStub };
  const certManager = createCertManagerClient(service);
  const { server, port } = await listenForFetch(() =>
    createApp(noDb, {
      auth: signedIn,
      access: { ownerUserId: 'user-1', isolated: false },
      aiService: service,
      certManager,
    }).listen(0, '127.0.0.1'),
  );
  try {
    for (const path of ['/api/ai-draft', '/api/certifications/import-cert-manager']) {
      const response = await fetch(`http://127.0.0.1:${String(port)}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'p' }),
      });
      await response.text();
    }
  } finally {
    server.close();
  }
  assert.deepEqual(
    bodies.map((body) => body['actingUser']),
    ['user-1', 'user-1'],
  );
});

test('a whole-answer call names the user it runs for, and none when there is no user', async () => {
  const { bodies, fetchStub } = recorder();
  const service = { baseUrl: 'http://ai', token: 't', fetch: fetchStub };
  const [tool] = toolsAsCaller([{ access: 'read', run: () => askAi(service, 'p', '/a') }]);
  await (tool!.run as (i: unknown, c: unknown) => Promise<unknown>)(
    {},
    { caller: { owner: 'user-2' } },
  );
  await askAi(service, 'p', '/a');
  assert.equal(bodies[0]?.['actingUser'], 'user-2');
  assert.ok(!('actingUser' in bodies[1]!));
});
