import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// #311: the top bar search finds this app's records and opens the screen of the one the owner picks.
afterEach(() => {
  vi.unstubAllGlobals();
});

test('a word from a saved record shows the record in the search and opens its screen', async () => {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      asked.push(url);
      const path = new URL(url, 'http://localhost').pathname;
      if (path === '/api/search') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                {
                  title: 'Acme Corp',
                  href: '/applications/3',
                  kind: 'content',
                  snippet: 'Application · Backend · submitted',
                },
              ],
            }),
          ),
        );
      }
      // The start page (Today) lists the applications; /api/health answers the service date.
      return Promise.resolve(
        new Response(JSON.stringify({ today: '2026-11-10', applications: [] })),
      );
    }),
  );
  window.history.replaceState(null, '', '/');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search this app' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search this app' }), {
    target: { value: 'acme' },
  });
  const option = await screen.findByRole('option', { name: /Acme Corp/ }, { timeout: 2000 });
  expect(asked).toContain('/api/search?q=acme');
  expect(option).toHaveTextContent('Application · Backend · submitted');
  expect(screen.getByRole('group', { name: 'Content' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(window.location.pathname).toBe('/applications/3');
});
