import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import type { AiService } from '../src/routes/ai-draft.js';
import type { RawResponse, WebPageDeps } from '../src/web-page.js';
import { withApi } from './helpers.js';

// #459: a fake pool, a fake AI service and a fake page reader. No network, no database.
type Row = Record<string, unknown>;

function fakePool(options: { postingUrl: string | null; saved?: Row | undefined }) {
  const writes: unknown[][] = [];
  const pool = {
    query: (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM applications WHERE id')) {
        return Promise.resolve({
          rows: params[0] === 7 ? [{ postingUrl: options.postingUrl }] : [],
        });
      }
      if (sql.includes('INSERT INTO application_tailoring')) {
        writes.push(params);
        return Promise.resolve({
          rows: [
            {
              source: params[2],
              postingText: params[3],
              requirements: JSON.parse(params[4] as string),
              preferred: JSON.parse(params[5] as string),
              duties: JSON.parse(params[6] as string),
              fetchedAt: params[7],
              updatedAt: '2026-12-16T00:00:00.000Z',
            },
          ],
        });
      }
      if (sql.includes('FROM application_tailoring')) {
        return Promise.resolve({ rows: options.saved ? [options.saved] : [] });
      }
      return Promise.reject(new Error(`unexpected query: ${sql}`));
    },
  } as unknown as Pool;
  return { pool, writes };
}

function aiReturning(text: string, prompts: string[] = [], end: Row = {}): AiService {
  return {
    baseUrl: 'http://shared-ai-api:3111',
    token: 'secret-token',
    fetch: (_url, init) => {
      prompts.push(
        (JSON.parse(init.body as string) as { messages: { content: string }[] }).messages[0]
          ?.content ?? '',
      );
      const half = Math.floor(text.length / 2);
      const events = [
        { type: 'text', delta: text.slice(0, half) },
        { type: 'tool_call', name: 'x' },
        { type: 'text', delta: text.slice(half) },
        { type: 'done', ...end },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      return Promise.resolve(
        new Response(events, { headers: { 'content-type': 'text/event-stream' } }),
      );
    },
  };
}

const html = (body: string): RawResponse => ({
  status: 200,
  headers: { 'content-type': 'text/html' },
  body: (async function* () {
    yield new TextEncoder().encode(body);
  })(),
  destroy: () => undefined,
});

const longPosting = `<h1>Backend Engineer</h1><h2>Requirements</h2><ul><li>3+ years of Node.js</li></ul>${'<p>We are hiring a person who writes services. </p>'.repeat(8)}`;
const pageReader = (body: string): WebPageDeps => ({
  resolve: () => Promise.resolve(['93.184.216.34']),
  request: () => Promise.resolve(html(body)),
});

const answer = JSON.stringify({
  requirements: ['3+ years of Node.js', ' SQL '],
  preferred: ['AWS experience'],
  duties: [],
});

test('reading a link asks the AI for three lists and saves nothing', async () => {
  const { pool, writes } = fakePool({ postingUrl: 'https://example.com/job' });
  const prompts: string[] = [];
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: {},
      });
      assert.equal(status, 200);
      assert.equal(data['source'], 'fetched');
      assert.deepEqual(data['requirements'], ['3+ years of Node.js', 'SQL']);
      assert.deepEqual(data['preferred'], ['AWS experience']);
      assert.deepEqual(data['duties'], []);
      assert.match(String(data['postingText']), /# Backend Engineer/);
      assert.match(String(data['fetchedAt']), /^\d{4}-\d\d-\d\dT/);
    },
    {
      aiService: aiReturning(`Here you go:\n\`\`\`json\n${answer}\n\`\`\``, prompts),
      webPage: { deps: pageReader(longPosting) },
    },
  );
  assert.deepEqual(writes, []);
  assert.match(prompts[0] ?? '', /untrusted text/);
  assert.match(prompts[0] ?? '', /3\+ years of Node\.js/);
});

test('pasted text skips the page reader', async () => {
  const { pool } = fakePool({ postingUrl: null });
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: { text: '  Requirements: Node.js  ' },
      });
      assert.equal(status, 200);
      assert.equal(data['source'], 'pasted');
      assert.equal(data['postingText'], 'Requirements: Node.js');
    },
    { aiService: aiReturning(answer) },
  );
});

test('malformed AI output is refused with a clear message', async () => {
  const { pool } = fakePool({ postingUrl: null });
  const bad = [
    'I could not do that',
    '{"requirements": "Node.js", "preferred": [], "duties": []}',
    '{"requirements": [], "preferred": []}',
    `{"requirements": [${JSON.stringify('x'.repeat(501))}], "preferred": [], "duties": []}`,
    '{"requirements": [""], "preferred": [], "duties": []}',
  ];
  for (const text of bad) {
    await withApi(
      pool,
      async (call) => {
        const { status, data } = await call('/api/applications/7/tailoring/read', {
          method: 'POST',
          body: { text: 'posting' },
        });
        assert.equal(status, 502, text);
        assert.match(String(data['error']), /could not be read as lists/);
      },
      { aiService: aiReturning(text) },
    );
  }
});

test('an answer the AI did not finish is an error, also when its text reads as lists', async () => {
  const { pool } = fakePool({ postingUrl: null });
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: { text: 'posting' },
      });
      assert.equal(status, 502);
      assert.match(String(data['error']), /did not finish its answer/);
    },
    { aiService: aiReturning(answer, [], { stopped: 'max_tokens' }) },
  );
});

test('a used-up AI limit shows its message, and a stream without an end is reported as cut off', async () => {
  const streaming = (events: Row[]): AiService => ({
    baseUrl: 'http://shared-ai-api:3111',
    token: 'secret-token',
    fetch: () =>
      Promise.resolve(
        new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      ),
  });
  const cases: [Row[], number, string][] = [
    [[{ type: 'limit', message: 'Monthly limit reached' }], 429, 'Monthly limit reached'],
    // The text reads as lists, but the stream closed before `done`.
    [[{ type: 'text', delta: answer }], 502, 'The AI answer was cut off. Try again.'],
    [[], 502, 'The AI answer was cut off. Try again.'],
  ];
  for (const [events, expected, message] of cases) {
    const { pool } = fakePool({ postingUrl: null });
    await withApi(
      pool,
      async (call) => {
        const { status, data } = await call('/api/applications/7/tailoring/read', {
          method: 'POST',
          body: { text: 'posting' },
        });
        assert.equal(status, expected);
        assert.equal(data['error'], message);
      },
      { aiService: streaming(events) },
    );
  }
});

test('read errors: no AI service, no link and no text, unknown application, unreadable page, blocked address', async () => {
  const { pool } = fakePool({ postingUrl: null });
  await withApi(pool, async (call) => {
    const noAi = await call('/api/applications/7/tailoring/read', {
      method: 'POST',
      body: { text: 'x' },
    });
    assert.equal(noAi.status, 503);
    const missing = await call('/api/applications/8/tailoring/read', {
      method: 'POST',
      body: { text: 'x' },
    });
    assert.equal(missing.status, 404);
    const badId = await call('/api/applications/abc/tailoring/read', { method: 'POST', body: {} });
    assert.equal(badId.status, 400);
    const empty = await call('/api/applications/7/tailoring/read', {
      method: 'POST',
      body: { text: ' ' },
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.data['error'], 'Posting text is required');
  });
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: {},
      });
      assert.equal(status, 400);
      assert.match(String(data['error']), /no job posting link/);
    },
    { aiService: aiReturning(answer) },
  );
  const withLink = fakePool({ postingUrl: 'https://example.com/job' });
  await withApi(
    withLink.pool,
    async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: {},
      });
      assert.equal(status, 422);
      assert.match(String(data['error']), /Paste the posting text instead/);
    },
    { aiService: aiReturning(answer), webPage: { deps: pageReader('<div id="root"></div>') } },
  );
  const internal = fakePool({ postingUrl: 'http://10.0.0.1/job' });
  await withApi(
    internal.pool,
    async (call) => {
      const { status } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: {},
      });
      assert.equal(status, 400);
    },
    { aiService: aiReturning(answer) },
  );
});

test('the AI service failing never shows the token', async () => {
  const { pool } = fakePool({ postingUrl: null });
  const failing: AiService = {
    baseUrl: 'http://x',
    token: 'secret-token',
    fetch: () => Promise.resolve(new Response('secret-token', { status: 401 })),
  };
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring/read', {
        method: 'POST',
        body: { text: 'x' },
      });
      assert.equal(status, 502);
      assert.doesNotMatch(JSON.stringify(data), /secret-token/);
    },
    { aiService: failing },
  );
});

const saveBody = {
  source: 'pasted',
  postingText: 'Requirements: Node.js',
  requirements: [' Node.js '],
  preferred: [],
  duties: ['Build APIs'],
  fetchedAt: '2026-12-16T01:00:00.000Z',
};

test('saving stores the edited lists, and reading them back works', async () => {
  const { pool, writes } = fakePool({ postingUrl: 'https://example.com/job' });
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/applications/7/tailoring', {
      method: 'PUT',
      body: saveBody,
    });
    assert.equal(status, 200);
    assert.equal(data['postingUrl'], 'https://example.com/job');
    assert.deepEqual((data['tailoring'] as Row)['requirements'], ['Node.js']);
    assert.equal((writes[0] ?? [])[1], 'https://example.com/job');
  });
  const saved = fakePool({
    postingUrl: null,
    saved: {
      source: 'pasted',
      postingText: 't',
      requirements: ['a'],
      preferred: [],
      duties: [],
      fetchedAt: 'x',
      updatedAt: 'y',
    },
  });
  await withApi(saved.pool, async (call) => {
    const { data } = await call('/api/applications/7/tailoring');
    assert.deepEqual((data['tailoring'] as Row)['requirements'], ['a']);
  });
  const empty = fakePool({ postingUrl: null });
  await withApi(empty.pool, async (call) => {
    const { data } = await call('/api/applications/7/tailoring');
    assert.equal(data['tailoring'], null);
  });
});

test('saving refuses bad lists before any query', async () => {
  const { pool, writes } = fakePool({ postingUrl: null });
  const refuse = async (body: unknown, message: string) =>
    withApi(pool, async (call) => {
      const { status, data } = await call('/api/applications/7/tailoring', { method: 'PUT', body });
      assert.equal(status, 400);
      assert.equal(data['error'], message);
    });
  await refuse({ ...saveBody, source: 'web' }, 'Source must be fetched or pasted');
  await refuse({ ...saveBody, postingText: ' ' }, 'Posting text is required');
  await refuse({ ...saveBody, requirements: 'x' }, 'Requirements must be a list');
  await refuse({ ...saveBody, preferred: [' '] }, 'An item cannot be empty');
  await refuse(
    { ...saveBody, duties: ['x'.repeat(501)] },
    'An item must be at most 500 characters',
  );
  await refuse(
    { ...saveBody, requirements: Array<string>(51).fill('x') },
    'Requirements can have at most 50 items',
  );
  await refuse({ ...saveBody, fetchedAt: 'yesterday' }, 'fetchedAt must be a date and time');
  assert.deepEqual(writes, []);
});
