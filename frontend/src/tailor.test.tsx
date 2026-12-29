import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import { cleanLists, moveItem } from './tailor-data';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

// Names here are made up for the test.

type Saved = {
  source: 'fetched' | 'pasted';
  postingText: string;
  requirements: string[];
  preferred: string[];
  duties: string[];
  fetchedAt: string;
  updatedAt: string;
} | null;

function serve(options: {
  postingUrl: string | null;
  saved?: Saved;
  readAnswer?: object;
  readError?: [number, string];
}) {
  const writes: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-12-16' });
      if (url === '/api/applications' && method === 'GET') {
        return json({
          applications: [{ id: 7, companyName: 'Acme', position: 'Backend', status: 'drafting' }],
        });
      }
      if (url === '/api/applications/7/tailoring' && method === 'GET') {
        return json({ postingUrl: options.postingUrl, tailoring: options.saved ?? null });
      }
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      writes.push({ method, url, body });
      if (url === '/api/applications/7/tailoring/read') {
        if (options.readError) return json({ error: options.readError[1] }, options.readError[0]);
        return json(options.readAnswer ?? {});
      }
      if (url === '/api/applications/7/tailoring' && method === 'PUT') {
        return json({
          postingUrl: options.postingUrl,
          tailoring: { ...(body as object), updatedAt: 'now' },
        });
      }
      return json({ error: 'unexpected' }, 500);
    }),
  );
  return writes;
}

const answer = {
  source: 'fetched',
  postingText: '# Backend\n- Node.js',
  requirements: ['3+ years of Node.js', 'SQL'],
  preferred: ['AWS'],
  duties: [],
  fetchedAt: '2026-12-16T01:00:00.000Z',
};

test('list helpers: blank rows are dropped and an item moves one place', () => {
  expect(cleanLists({ requirements: [' a ', ' '], preferred: [], duties: ['b'] })).toEqual({
    requirements: ['a'],
    preferred: [],
    duties: ['b'],
  });
  expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
  expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
  expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
});

test('reading the link fills the three lists, which can be edited, reordered and saved', async () => {
  const writes = serve({ postingUrl: 'https://example.com/job', readAnswer: answer });
  window.history.pushState({}, '', '/applications/7/tailor');
  render(<App />);
  const user = userEvent.setup();
  expect(await screen.findByText('https://example.com/job')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Read posting' }));
  expect(await screen.findByDisplayValue('3+ years of Node.js')).toBeTruthy();
  expect(screen.getByDisplayValue('AWS')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Move Requirements 2 up' }));
  await user.clear(screen.getByLabelText('Preferred qualifications 1'));
  await user.type(screen.getByLabelText('Preferred qualifications 1'), 'AWS or GCP');
  await user.click(screen.getByRole('button', { name: 'Add duty' }));
  await user.type(screen.getByLabelText('Duties 1'), 'Build APIs');
  await user.click(screen.getByRole('button', { name: 'Remove Requirements 2' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Saved.')).toBeTruthy();
  const put = writes.find((w) => w.method === 'PUT');
  expect(put?.body).toEqual({
    source: 'fetched',
    postingText: '# Backend\n- Node.js',
    fetchedAt: '2026-12-16T01:00:00.000Z',
    requirements: ['SQL'],
    preferred: ['AWS or GCP'],
    duties: ['Build APIs'],
  });
});

test('a page that cannot be read shows the message and offers pasted text, which is sent as text', async () => {
  const writes = serve({
    postingUrl: 'https://example.com/job',
    readError: [422, 'The page has too little readable text. Paste the posting text instead.'],
  });
  window.history.pushState({}, '', '/applications/7/tailor');
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Read posting' }));
  expect(await screen.findByText(/Paste the posting text instead/)).toBeTruthy();
  await user.type(screen.getByLabelText('Posting text'), 'Requirements: Node.js');
  await user.click(screen.getByRole('button', { name: 'Read pasted text' }));
  await waitFor(() => {
    expect(writes.filter((w) => w.url.endsWith('/read')).at(-1)?.body).toEqual({
      text: 'Requirements: Node.js',
    });
  });
});

test('without a posting link the Read button is off, and a saved record is shown', async () => {
  serve({
    postingUrl: null,
    saved: {
      source: 'pasted',
      postingText: 'text',
      requirements: ['Saved requirement'],
      preferred: [],
      duties: [],
      fetchedAt: '2026-12-16T01:00:00.000Z',
      updatedAt: 'x',
    },
  });
  window.history.pushState({}, '', '/applications/7/tailor');
  render(<App />);
  expect(await screen.findByDisplayValue('Saved requirement')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Read posting' }).hasAttribute('disabled')).toBe(true);
  expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(false);
});

test('Save stays off until a posting has been read or pasted', async () => {
  serve({ postingUrl: 'https://example.com/job' });
  window.history.pushState({}, '', '/applications/7/tailor');
  render(<App />);
  await screen.findByText('https://example.com/job');
  expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
});

test('reading again asks before it replaces unsaved lists, and not after they are saved', async () => {
  const writes = serve({ postingUrl: 'https://example.com/job', readAnswer: answer });
  const reads = () => writes.filter((w) => w.url.endsWith('/read')).length;
  window.history.pushState({}, '', '/applications/7/tailor');
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Read posting' }));
  await user.type(await screen.findByLabelText('Requirements 2'), ' tuning');
  await user.click(screen.getByRole('button', { name: 'Read posting' }));
  expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByLabelText('Requirements 2')).toHaveValue('SQL tuning');
  expect(reads()).toBe(1);

  await user.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved.');
  await user.click(screen.getByRole('button', { name: 'Read posting' }));
  await waitFor(() => expect(screen.getByLabelText('Requirements 2')).toHaveValue('SQL'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(reads()).toBe(2);
});
