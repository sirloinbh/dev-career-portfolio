import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { type BrandingLink, reorderCalls } from './branding-data';
import { preloadPages } from './pages';
import { must } from './test/must';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Names here are made up for the test.

const link = (over: Partial<BrandingLink> = {}): BrandingLink => ({
  id: 1,
  platform: 'github',
  label: 'My GitHub',
  url: 'https://github.com/example',
  sortOrder: 0,
  ...over,
});

function serve(initial: BrandingLink[], options: { failList?: boolean } = {}) {
  let links = [...initial];
  let nextId = 100;
  const writes: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-11-05' });
      // #493: a user with saved settings goes straight to the app.
      if (url === '/api/settings')
        return json({
          settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
          saved: true,
        });
      if (url === '/api/branding-links' && method === 'GET') {
        if (options.failList) return json({ error: 'down' }, 500);
        return json({ brandingLinks: [...links].sort((a, b) => a.sortOrder - b.sortOrder) });
      }
      const body = init?.body ? (JSON.parse(String(init.body)) as Partial<BrandingLink>) : null;
      writes.push({ method, url, body });
      if (url === '/api/branding-links' && method === 'POST') {
        if (!body?.url?.startsWith('http'))
          return json(
            {
              error: 'Link must start with http:// or https://',
              fields: [{ path: 'url', message: 'Link must start with http:// or https://' }],
            },
            400,
          );
        const created = {
          ...link(),
          ...body,
          id: nextId++,
          sortOrder: links.length,
        };
        links.push(created);
        return json({ brandingLink: created }, 201);
      }
      const id = Number(url.split('/').pop());
      if (method === 'PUT') {
        links = links.map((l) => (l.id === id ? { ...l, ...body } : l));
        return json({ brandingLink: links.find((l) => l.id === id) });
      }
      if (method === 'DELETE') {
        links = links.filter((l) => l.id !== id);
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

test('the menu has Branding after Share, and the page shows saved links with platform and address', async () => {
  serve([
    link(),
    link({
      id: 2,
      platform: 'blog',
      label: 'Dev blog',
      url: 'https://blog.example.com',
      sortOrder: 1,
    }),
  ]);
  window.history.pushState({}, '', '/');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const labels = within(menu)
    .getAllByRole('link')
    .map((l) => l.textContent);
  expect(labels.indexOf('Branding')).toBe(labels.indexOf('Share') + 1);
  await userEvent.setup().click(within(menu).getByRole('link', { name: 'Branding' }));
  const list = await screen.findByRole('list', { name: 'Links' });
  const items = within(list).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(within(must(items[0])).getByText('My GitHub')).toBeTruthy();
  expect(within(must(items[0])).getByText('GitHub')).toBeTruthy();
  expect(
    within(must(items[0]))
      .getByRole('link', { name: /github\.com\/example/ })
      .getAttribute('href'),
  ).toBe('https://github.com/example');
  expect(within(must(items[1])).getByText('Blog')).toBeTruthy();
});

test('a link can be added, and a refused address shows the server message', async () => {
  const writes = serve([]);
  window.history.pushState({}, '', '/branding');
  render(<App />);
  const user = userEvent.setup();
  expect(await screen.findByText('No links yet')).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Platform'), 'linkedin');
  await user.type(screen.getByLabelText('Name'), 'Me on LinkedIn');
  await user.type(screen.getByLabelText('Link'), 'linkedin.com/in/me');
  await user.click(screen.getByRole('button', { name: 'Add link' }));
  expect(await screen.findByText('Link must start with http:// or https://')).toBeTruthy();
  await user.clear(screen.getByLabelText('Link'));
  await user.type(screen.getByLabelText('Link'), 'https://www.linkedin.com/in/me');
  await user.click(screen.getByRole('button', { name: 'Add link' }));
  expect(await screen.findByText('Me on LinkedIn')).toBeTruthy();
  expect(writes.at(-1)?.body).toEqual({
    platform: 'linkedin',
    label: 'Me on LinkedIn',
    url: 'https://www.linkedin.com/in/me',
  });
});

test('a link can be edited and deleted after a confirmation', async () => {
  const writes = serve([link()]);
  window.history.pushState({}, '', '/branding');
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit My GitHub' }));
  const name = screen.getByLabelText('Name');
  await user.clear(name);
  await user.type(name, 'Code');
  await user.click(screen.getByRole('button', { name: 'Save link' }));
  expect(await screen.findByText('Code')).toBeTruthy();
  expect(writes.at(-1)).toMatchObject({ method: 'PUT', url: '/api/branding-links/1' });

  await user.click(screen.getByRole('button', { name: 'Delete Code' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.getByText('No links yet')).toBeTruthy());
  expect(writes.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/branding-links/1' });
});

test('moving a link down swaps the saved order', async () => {
  const writes = serve([link(), link({ id: 2, label: 'Second', sortOrder: 1 })]);
  window.history.pushState({}, '', '/branding');
  render(<App />);
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Move My GitHub down' }));
  await waitFor(() => {
    const items = within(screen.getByRole('list', { name: 'Links' })).getAllByRole('listitem');
    expect(within(must(items[0])).getByText('Second')).toBeTruthy();
  });
  expect(writes.map((w) => [w.url, (w.body as BrandingLink).sortOrder])).toEqual([
    ['/api/branding-links/2', 0],
    ['/api/branding-links/1', 1],
  ]);
});

test('a failed load says so and offers another try', async () => {
  serve([], { failList: true });
  window.history.pushState({}, '', '/branding');
  render(<App />);
  expect(await screen.findByText('Could not load the links.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

test('reorderCalls renumbers ties and stops at the ends', () => {
  const rows = [
    link({ id: 1, sortOrder: 0 }),
    link({ id: 2, sortOrder: 0 }),
    link({ id: 3, sortOrder: 0 }),
  ];
  expect(reorderCalls(rows, 0, -1)).toEqual([]);
  expect(reorderCalls(rows, 2, 1)).toEqual([]);
  expect(reorderCalls(rows, 2, -1).map((c) => [c.id, c.input.sortOrder])).toEqual([
    [3, 1],
    [2, 2],
  ]);
});
