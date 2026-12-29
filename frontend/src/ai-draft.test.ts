import { afterEach, expect, test, vi } from 'vitest';

import { buildDraftPrompt, DraftError, serviceDraftStream, splitDraft } from './ai-draft';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('the prompt carries the form text and names the read tools and the heading format', () => {
  const prompt = buildDraftPrompt('  1. Why us?  ');
  expect(prompt).toContain('1. Why us?');
  for (const tool of [
    'list_careers',
    'list_educations',
    'list_projects',
    'list_certifications',
    'list_skills',
  ]) {
    expect(prompt).toContain(tool);
  }
  expect(prompt).toContain('"### "');
});

test('the answer is split into one block per heading', () => {
  expect(splitDraft('### Question: Why us?\nBecause.\nReally.\n\n### Strengths\nRedis')).toEqual([
    { question: 'Why us?', answer: 'Because.\nReally.' },
    { question: 'Strengths', answer: 'Redis' },
  ]);
});

test('text before the first heading is dropped, and a text without headings is one block', () => {
  expect(splitDraft('Sure!\n### Q1\nA1')).toEqual([{ question: 'Q1', answer: 'A1' }]);
  expect(splitDraft('Just a paragraph')).toEqual([{ question: '', answer: 'Just a paragraph' }]);
  expect(splitDraft('')).toEqual([]);
});

/** A fetch that answers one chat turn with these server-sent events. */
function serveEvents(events: object[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
          headers: { 'content-type': 'text/event-stream' },
        }),
      ),
    ),
  );
}

const run = (events: object[]) => {
  serveEvents(events);
  const text: string[] = [];
  const tools: string[] = [];
  const done = serviceDraftStream('/api/ai-draft')('prompt', {
    signal: new AbortController().signal,
    onText: (delta) => text.push(delta),
    onTool: (tool) => tools.push(tool),
  });
  return { done, text, tools };
};

test('text and tool calls reach the handlers', async () => {
  const { done, text, tools } = run([
    { type: 'start', conversationId: 'c' },
    {
      type: 'tool_call',
      id: '1',
      app: 'dev_career_portfolio',
      tool: 'list_careers',
      input: {},
      readOnly: true,
    },
    { type: 'text', delta: '### Q\n' },
    { type: 'text', delta: 'A' },
    { type: 'done', conversationId: 'c' },
  ]);
  await done;
  expect(text.join('')).toBe('### Q\nA');
  expect(tools).toEqual(['list_careers']);
});

test('a limit or error event becomes a DraftError with its message', async () => {
  await expect(run([{ type: 'limit', message: 'Monthly limit reached' }]).done).rejects.toThrow(
    new DraftError('Monthly limit reached'),
  );
  await expect(run([{ type: 'error', message: 'Model failed' }]).done).rejects.toThrow(
    'Model failed',
  );
});

test('a stream that ends without done is reported as cut off', async () => {
  await expect(run([{ type: 'text', delta: 'half' }]).done).rejects.toThrow(
    'The answer was cut off',
  );
});

test('an answer the AI did not finish is an error, although the stream ended with done', async () => {
  const text = { type: 'text', delta: 'half' };
  const done = (stopped: string) => ({ type: 'done', conversationId: 'c', stopped });
  await expect(run([text, done('max_tokens')]).done).rejects.toThrow(
    new DraftError('The answer was cut off. Try again.'),
  );
  await expect(run([text, done('refusal')]).done).rejects.toThrow('The AI declined to finish');
});

test('the stream posts the prompt to the backend, never to shared-ai', async () => {
  const { done } = run([{ type: 'done', conversationId: 'c' }]);
  await done;
  const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('/api/ai-draft');
  expect(JSON.parse(init.body as string)).toEqual({ prompt: 'prompt' });
});

test('a refused request shows the server message', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        Response.json({ error: 'The AI service is not connected yet' }, { status: 503 }),
      ),
    ),
  );
  await expect(
    serviceDraftStream()('p', {
      signal: new AbortController().signal,
      onText: vi.fn(),
      onTool: vi.fn(),
    }),
  ).rejects.toThrow('The AI service is not connected yet');
});
