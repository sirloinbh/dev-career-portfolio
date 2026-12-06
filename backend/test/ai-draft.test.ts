import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { type AiService, aiServiceFromEnv } from '../src/routes/ai-draft.js';
import { listenForFetch } from './helpers.js';

// #303: no database is read; shared-ai is a stubbed fetch (it is not reachable from tests).
const noDb = {
  query: () => Promise.reject(new Error('drafting must not touch the database')),
} as unknown as Pool;

async function post(body: unknown, aiService: AiService | undefined) {
  const { server, port } = await listenForFetch(() =>
    createApp(noDb, { aiService }).listen(0, '127.0.0.1'),
  );
  try {
    const response = await fetch(`http://127.0.0.1:${String(port)}/api/ai-draft`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      text: await response.text(),
    };
  } finally {
    server.close();
  }
}

const events =
  'data: {"type":"text","delta":"### Q\\nA"}\n\ndata: {"type":"done","conversationId":"c"}\n\n';

test('the prompt goes to shared-ai with the bearer token and the event stream comes back unchanged', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const service: AiService = {
    baseUrl: 'http://shared-ai-api:3111/',
    token: 'secret-token',
    fetch: (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(
        new Response(events, { headers: { 'content-type': 'text/event-stream' } }),
      );
    },
  };
  const { status, type, text } = await post({ prompt: '  Draft this  ' }, service);
  assert.equal(status, 200);
  assert.match(type ?? '', /text\/event-stream/);
  assert.equal(text, events);
  assert.equal(calls[0]?.url, 'http://shared-ai-api:3111/api/service/chat');
  const headers = calls[0]?.init.headers as Record<string, string>;
  assert.equal(headers['authorization'], 'Bearer secret-token');
  assert.deepEqual(JSON.parse(calls[0]?.init.body as string), {
    messages: [{ role: 'user', content: 'Draft this' }],
    context: { app: 'dev-career-portfolio', page: '/resume' },
  });
});

test('a bad body is a 400 and nothing is sent to shared-ai', async () => {
  let called = false;
  const service: AiService = {
    baseUrl: 'http://x',
    token: 't',
    fetch: () => {
      called = true;
      return Promise.resolve(new Response(''));
    },
  };
  assert.equal((await post({ prompt: '   ' }, service)).status, 400);
  assert.equal((await post({}, service)).status, 400);
  assert.equal((await post({ prompt: 'x'.repeat(60_001) }, service)).status, 400);
  assert.equal(called, false);
});

test('without a service it is a 503, and shared-ai failures never show the token', async () => {
  assert.equal((await post({ prompt: 'p' }, undefined)).status, 503);

  const failing = (make: () => Promise<Response>): AiService => ({
    baseUrl: 'http://x',
    token: 'secret-token',
    fetch: make,
  });
  const busy = await post(
    { prompt: 'p' },
    failing(() => Promise.resolve(new Response('', { status: 429 }))),
  );
  assert.equal(busy.status, 429);
  const refused = await post(
    { prompt: 'p' },
    failing(() => Promise.resolve(new Response('', { status: 401 }))),
  );
  assert.equal(refused.status, 502);
  const down = await post(
    { prompt: 'p' },
    failing(() => Promise.reject(new Error('ECONNREFUSED secret-token'))),
  );
  assert.equal(down.status, 502);
  for (const result of [busy, refused, down]) assert.ok(!result.text.includes('secret-token'));
});

test('the service is on only when both env values are set', () => {
  assert.equal(aiServiceFromEnv({}), undefined);
  assert.equal(aiServiceFromEnv({ AI_SERVICE_URL: 'http://x' }), undefined);
  assert.deepEqual(aiServiceFromEnv({ AI_SERVICE_URL: ' http://x ', AI_SERVICE_TOKEN: ' t ' }), {
    baseUrl: 'http://x',
    token: 't',
  });
});
