import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { App } from './app';
import { findLive } from './test/live';

// The overview also loads its summary (#221); an empty one keeps these tests about the shell.
const emptySummary = {
  today: '2026-10-26',
  windows: { deadlineDays: 14, interviewDays: 14, expiryDays: 90 },
  counts: { educations: 0, careers: 0, projects: 0, skills: 0, certifications: 0, applications: 0 },
  upcomingDeadlines: [],
  upcomingInterviews: [],
  expiringCertifications: [],
  recentlyChanged: [],
};

// Answers /api/health with `body`; the start page's /api/applications gets an empty list and the Dashboard's
// /api/dashboard an empty summary.
const health = (body: object, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        new URL(String(input), 'http://localhost').pathname === '/api/applications'
          ? new Response(JSON.stringify({ applications: [] }))
          : new URL(String(input), 'http://localhost').pathname === '/api/dashboard'
            ? new Response(JSON.stringify(emptySummary))
            : new Response(JSON.stringify(body), { status }),
      ),
    ),
  );

test('opens on Today and shows the server date from /api/health on the Dashboard', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/');
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  expect(await screen.findByText('Nothing due')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Add application' })).toHaveAttribute(
    'href',
    '/applications/new',
  );
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Dashboard' }));
  expect(window.location.pathname).toBe('/dashboard');
  expect(await screen.findByText('Server connected · 2026-10-26')).toBeInTheDocument();
});

test('the menu starts with Today and has Dashboard just above Settings', () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const labels = within(menu)
    .getAllByRole('link')
    .map((link) => link.textContent);
  expect(labels[0]).toBe('Today');
  expect(labels.slice(-2)).toEqual(['Dashboard', 'Settings']);
});

test('reports a server error as an alert', async () => {
  health({ error: 'Cannot connect to the database' }, 503);
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Cannot connect to the database');
});

test('each page has its own address and is marked in the main menu', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Settings' }));
  expect(window.location.pathname).toBe('/settings');
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('an unknown address falls back to Today', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/no-such-page');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/');
});

// The sign-in gate only exists on a host under the root domain. jsdom's host is localhost, so these
// tests stub the location (and the session check at /api/me) the way a deployed page sees them.
function deployedPage(me: () => Response) {
  const assign = vi.fn();
  vi.stubGlobal('location', {
    protocol: 'https:',
    hostname: 'career.daysofme.com',
    host: 'career.daysofme.com',
    origin: 'https://career.daysofme.com',
    href: 'https://career.daysofme.com/',
    pathname: '/',
    search: '',
    hash: '',
    assign,
    reload: vi.fn(),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const path = new URL(String(input), 'https://career.daysofme.com').pathname;
      if (path === '/api/me') return Promise.resolve(me());
      if (path === '/api/health')
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-10-26' })));
      if (path === '/api/dashboard')
        return Promise.resolve(new Response(JSON.stringify(emptySummary)));
      if (path === '/api/applications') return Promise.resolve(json({ applications: [] }));
      throw new Error(`Unexpected request to ${path}`);
    }),
  );
  return assign;
}

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

test('a signed-out visitor sees the checking state, then is sent to sign-in', async () => {
  const assign = deployedPage(() => json({ error: 'unauthorized' }, 401));
  render(<App />);
  expect(screen.getByText('Checking your sign-in…')).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  await vi.waitFor(() =>
    expect(assign).toHaveBeenCalledWith(
      `https://auth.daysofme.com/sign-in?returnTo=${encodeURIComponent('https://career.daysofme.com/')}`,
    ),
  );
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
});

test('a signed-in visitor gets the app with the account name and a sign-out link', async () => {
  deployedPage(() => json({ user: { id: 'u1', email: 'me@example.com', name: 'Demo Person' } }));
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  expect(screen.getByText('Demo Person')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign out' })).toHaveAttribute(
    'href',
    `https://auth.daysofme.com/sign-out?returnTo=${encodeURIComponent('https://career.daysofme.com')}`,
  );
});

test('a failed session check shows a retry instead of the app', async () => {
  deployedPage(() => json({ error: 'down' }, 500));
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Could not check your sign-in.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
});

// Every list endpoint answers an empty list, so the Profile pages open without data (#293).
const emptyLists = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            today: '2026-10-26',
            educations: [],
            careers: [],
            projects: [],
            skills: [],
            certifications: [],
            applications: [],
          }),
        ),
      ),
    ),
  );

test('the menu has one Profile item instead of the five profile items, and Today stays first', () => {
  emptyLists();
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const labels = within(menu)
    .getAllByRole('link')
    .map((link) => link.textContent);
  expect(labels[0]).toBe('Today');
  expect(labels[1]).toBe('Profile');
  for (const gone of ['Education', 'Career', 'Projects', 'Skills', 'Certifications']) {
    expect(labels).not.toContain(gone);
  }
  expect(within(menu).getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
});

test('all five tabs open their lists and the add and edit pages keep the tab bar', async () => {
  emptyLists();
  window.history.replaceState(null, '', '/profile');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const tabs = screen.getByRole('navigation', { name: 'Profile sections' });
  expect(window.location.pathname).toBe('/profile/educations');
  for (const [tab, path] of [
    ['Education', '/profile/educations'],
    ['Career', '/profile/careers'],
    ['Projects', '/profile/projects'],
    ['Skills', '/profile/skills'],
    ['Certifications', '/profile/certifications'],
  ]) {
    fireEvent.click(within(tabs).getByRole('link', { name: tab ?? '' }));
    expect(window.location.pathname).toBe(path);
    expect(within(tabs).getByRole('link', { name: tab ?? '' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(menu).getByRole('link', { name: 'Profile' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }
  // An add page and an edit page keep the tab bar and mark their own tab.
  window.history.pushState(null, '', '/profile/skills/new');
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(await screen.findByRole('heading', { level: 1, name: 'Add skill' })).toBeInTheDocument();
  expect(within(tabs).getByRole('link', { name: 'Skills' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('old addresses still work: they move to the Profile area and keep the id and the search', async () => {
  emptyLists();
  for (const [old, now] of [
    ['/careers', '/profile/careers'],
    ['/projects/new', '/profile/projects/new'],
    ['/certifications/7/edit', '/profile/certifications/7/edit'],
    ['/educations?q=univ', '/profile/educations?q=univ'],
  ] as const) {
    window.history.replaceState(null, '', old);
    const { unmount } = render(<App />);
    await screen.findByRole('navigation', { name: 'Profile sections' });
    expect(window.location.pathname + window.location.search).toBe(now);
    unmount();
  }
});
