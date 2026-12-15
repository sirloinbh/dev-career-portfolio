import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import type { Application } from './application-data';
import { preloadPages } from './pages';
import { must } from './test/must';
import { parseRequest, unexpectedRequest } from './test/route';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

// Companies here are made up for the test.
const posting: Application = {
  id: 7,
  companyName: '시작회사',
  position: '백엔드',
  postingUrl: 'https://jobs.example.com/7',
  deadline: '2026-12-30',
  status: 'considering',
  memo: '메모',
  companySize: 'large',
  technologies: ['Java'],
};

function serve(options: { failMove?: boolean } = {}) {
  let store: Application[] = [posting];
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      const json = (data: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (request.path === '/api/health') return json({ today: '2026-12-16' });
      if (request.method === 'GET' && request.path === '/api/applications') {
        return json({ applications: store });
      }
      if (request.method === 'GET' && request.path.endsWith('/questions')) {
        return json({ questions: [] });
      }
      if (request.method === 'PUT' && request.id === 7) {
        writes.push({
          method: request.method,
          path: request.path,
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        });
        if (options.failMove) return json({ error: 'The server is busy' }, 500);
        store = store.map((item) => ({ ...item, status: 'drafting' }));
        return json({ application: store[0] });
      }
      if (request.method === 'GET' && request.path.startsWith('/api/applications/7')) {
        return json({ application: store[0], history: [] });
      }
      return unexpectedRequest(request);
    }),
  );
  return writes;
}

test('Start application moves the posting to Drafting without touching its other fields, then opens it', async () => {
  const writes = serve();
  window.history.pushState({}, '', '/postings');
  render(<App />);
  const user = userEvent.setup();
  const card = await screen.findByRole('listitem', { name: '시작회사' });
  await user.click(within(card).getByRole('button', { name: 'Start application for 시작회사' }));
  // The move sends the base fields only (the server keeps the posting columns), with the new status.
  await waitFor(() => {
    expect(writes).toHaveLength(1);
  });
  const sent = must(writes[0]);
  expect(sent.body).toMatchObject({
    companyName: '시작회사',
    postingUrl: 'https://jobs.example.com/7',
    deadline: '2026-12-30',
    status: 'drafting',
    memo: '메모',
  });
  expect(Object.keys(sent.body)).not.toContain('technologies');
  // It opens the application's cover letter screen.
  await waitFor(() => {
    expect(window.location.pathname).toBe('/applications/7');
  });
});

test('a failed start keeps the posting on the list and says why', async () => {
  serve({ failMove: true });
  window.history.pushState({}, '', '/postings');
  render(<App />);
  const user = userEvent.setup();
  const card = await screen.findByRole('listitem', { name: '시작회사' });
  await user.click(within(card).getByRole('button', { name: 'Start application for 시작회사' }));
  expect(await screen.findByText('The server is busy')).toBeTruthy();
  expect(window.location.pathname).toBe('/postings');
  expect(screen.getByRole('listitem', { name: '시작회사' })).toBeTruthy();
});
