import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { serviceToday } from './lib/format';
import { preloadPages } from './pages';
import { type SearchNote, toSearchNoteInput } from './search-note-data';
import { must } from './test/must';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Names here are made up for the test.

const note = (over: Partial<SearchNote> = {}): SearchNote => ({
  id: 1,
  date: '2026-12-01',
  title: 'First round',
  body: 'Checked two sites',
  followUps: [
    { id: 10, text: 'Re-check site A', done: false },
    { id: 11, text: 'Re-check site B', done: true },
  ],
  ...over,
});

function serve(initial: SearchNote[]) {
  let notes = [...initial];
  const writes: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-12-05' });
      if (url === '/api/search-notes' && method === 'GET') return json({ searchNotes: notes });
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      writes.push({ method, url, body });
      if (url === '/api/search-notes' && method === 'POST') {
        if (!body?.['title']) return json({ error: 'Title is required' }, 400);
        const created = note({
          id: 5,
          title: String(body['title']),
          date: String(body['date']),
          body: null,
          followUps: [],
        });
        notes = [created, ...notes];
        return json({ searchNote: created }, 201);
      }
      const tick = /^\/api\/search-notes\/(\d+)\/follow-ups\/(\d+)$/.exec(url);
      if (tick && method === 'PATCH') {
        notes = notes.map((n) => ({
          ...n,
          followUps: n.followUps.map((f) =>
            f.id === Number(tick[2]) ? { ...f, done: body?.['done'] === true } : f,
          ),
        }));
        return json({ searchNote: notes[0] });
      }
      const id = Number(url.split('/').pop());
      if (method === 'PUT') {
        notes = notes.map((n) => (n.id === id ? { ...n, title: String(body?.['title']) } : n));
        return json({ searchNote: notes.find((n) => n.id === id) });
      }
      if (method === 'DELETE') {
        notes = notes.filter((n) => n.id !== id);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return json({ error: 'unexpected ' + url }, 500);
    }),
  );
  return writes;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

test('the form body drops blank follow-ups and keeps the id of a saved one', () => {
  expect(
    toSearchNoteInput({
      date: '2026-12-01',
      title: ' Round ',
      body: ' ',
      followUps: [
        { id: 3, text: ' A ', done: true },
        { text: '   ', done: false },
        { text: 'B', done: false },
      ],
    }),
  ).toEqual({
    date: '2026-12-01',
    title: 'Round',
    body: '',
    followUps: [
      { id: 3, text: 'A', done: true },
      { text: 'B', done: false },
    ],
  });
});

test('notes show with their follow-ups and the count still to do', async () => {
  serve([note()]);
  window.history.pushState({}, '', '/search-notes');
  render(<App />);
  const list = await screen.findByRole('list', { name: 'Notes' });
  const item = within(list).getAllByRole('listitem')[0];
  expect(within(must(item)).getByText('First round')).toBeTruthy();
  expect(within(must(item)).getByText('1 to do')).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Re-check site A' }).getAttribute('data-state')).toBe(
    'unchecked',
  );
  expect(screen.getByRole('checkbox', { name: 'Re-check site B' }).getAttribute('data-state')).toBe(
    'checked',
  );
});

test('a note is added with a follow-up, and a refused title shows the server message', async () => {
  const writes = serve([]);
  window.history.pushState({}, '', '/search-notes');
  render(<App />);
  const user = userEvent.setup();
  expect(await screen.findByText('No notes yet')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Add follow-up' }));
  await user.type(screen.getByLabelText('Follow-up 1'), 'Check site C');
  await user.click(screen.getByRole('button', { name: 'Add note' }));
  expect(await screen.findByText('Title is required')).toBeTruthy();
  await user.type(screen.getByLabelText('Title'), 'Second round');
  await user.click(screen.getByRole('button', { name: 'Add note' }));
  expect(await screen.findByText('Note added.')).toBeTruthy();
  expect(writes.at(-1)?.body).toEqual({
    date: serviceToday(),
    title: 'Second round',
    body: '',
    followUps: [{ text: 'Check site C', done: false }],
  });
});

test('ticking a follow-up sends only the tick', async () => {
  const writes = serve([note()]);
  window.history.pushState({}, '', '/search-notes');
  render(<App />);
  await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Re-check site A' }));
  await vi.waitFor(() => {
    expect(writes.at(-1)).toEqual({
      method: 'PATCH',
      url: '/api/search-notes/1/follow-ups/10',
      body: { done: true },
    });
  });
});

test('a note can be edited and deleted after a confirmation', async () => {
  const writes = serve([note()]);
  window.history.pushState({}, '', '/search-notes');
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit First round' }));
  expect(screen.getByLabelText('Title')).toHaveProperty('value', 'First round');
  expect(screen.getByLabelText('Follow-up 2')).toHaveProperty('value', 'Re-check site B');
  await user.clear(screen.getByLabelText('Title'));
  await user.type(screen.getByLabelText('Title'), 'Renamed');
  await user.click(screen.getByRole('button', { name: 'Save note' }));
  expect(await screen.findByText('Note saved.')).toBeTruthy();
  expect(writes.at(-1)?.method).toBe('PUT');
  expect(
    (writes.at(-1)?.body as { followUps: { id: number }[] }).followUps.map((f) => f.id),
  ).toEqual([10, 11]);

  await user.click(screen.getByRole('button', { name: 'Delete Renamed' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('No notes yet')).toBeTruthy();
  expect(writes.at(-1)?.method).toBe('DELETE');
});
