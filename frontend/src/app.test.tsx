import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import { findLive } from './test/live';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// The overview also loads its summary (#221); an empty one keeps these tests about the shell.
const emptySummary = {
  today: '2026-10-26',
  windows: { deadlineDays: 14, interviewDays: 14, expiryDays: 90 },
  counts: { educations: 0, careers: 0, projects: 0, skills: 0, certifications: 0, applications: 0 },
  upcomingDeadlines: [],
  closingPostings: [],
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

test('opens on Home, Today is at /today, and the Dashboard shows the server date from /api/health', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
  const nav = screen.getByRole('navigation', { name: 'Main menu' });
  expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  fireEvent.click(within(nav).getByRole('link', { name: 'Today' }));
  expect(window.location.pathname).toBe('/today');
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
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

test('the menu starts with Home and Today and ends with Dashboard, Level, Settings', () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const labels = within(menu)
    .getAllByRole('link')
    .map((link) => link.textContent);
  expect(labels.slice(0, 2)).toEqual(['Home', 'Today']);
  expect(labels.slice(-3)).toEqual(['Dashboard', 'Level', 'Settings']);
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

test('an unknown address falls back to Home', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/no-such-page');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/');
});

// The sign-in gate only exists on a host under the root domain. jsdom's host is localhost, so these
// tests stub the location (and the session check at /api/me) the way a deployed page sees them.
function deployedPage(me: () => Response, pathname = '/') {
  const assign = vi.fn();
  window.history.replaceState(null, '', pathname);
  vi.stubGlobal('location', {
    protocol: 'https:',
    hostname: 'career.daysofme.com',
    host: 'career.daysofme.com',
    origin: 'https://career.daysofme.com',
    href: `https://career.daysofme.com${pathname}`,
    pathname,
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
      if (path === '/api/home') return Promise.resolve(json(publicHome));
      throw new Error(`Unexpected request to ${path}`);
    }),
  );
  return assign;
}

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

const publicHome = {
  headline: 'Full-stack engineer',
  introduction: 'I build **whole** products.',
  resume: '# Resume Owner\n\n## Career\n\n- Company A',
  updatedAt: '2026-12-16T00:00:00.000Z',
};

test('#452: a signed-out visitor at / sees the public Home page with a sign-in link, not the app', async () => {
  const assign = deployedPage(() => json({ error: 'unauthorized' }, 401));
  render(<App />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Full-stack engineer' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Introduction' })).toBeInTheDocument();
  expect(screen.getByText('whole')).toContainHTML('strong');
  expect(screen.getByRole('heading', { level: 2, name: 'Resume' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 3, name: 'Resume Owner' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    `https://auth.daysofme.com/sign-in?returnTo=${encodeURIComponent('https://career.daysofme.com/')}`,
  );
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  expect(assign).not.toHaveBeenCalled();
});

test('a signed-out visitor on any other page sees the checking state, then is sent to sign-in', async () => {
  const assign = deployedPage(() => json({ error: 'unauthorized' }, 401), '/careers');
  render(<App />);
  expect(screen.getByText('Checking your sign-in…')).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
  await vi.waitFor(() =>
    expect(assign).toHaveBeenCalledWith(
      `https://auth.daysofme.com/sign-in?returnTo=${encodeURIComponent('https://career.daysofme.com/careers')}`,
    ),
  );
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
});

test('a signed-in visitor gets the app with an account menu for their name', async () => {
  deployedPage(() => json({ user: { id: 'u1', email: 'me@example.com', name: 'Demo Person' } }));
  render(<App />);
  // #452: the owner at / gets Home inside the app, with an Edit button.
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Full-stack engineer' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/home/edit');
  // The synced top bar shows an account menu (project-standards#1597); its name, My account and Sign out items are
  // covered by components/account-menu/account-menu.test.tsx.
  expect(screen.getByRole('button', { name: 'Account menu for Demo Person' })).toBeInTheDocument();
});

test('a failed session check shows a retry instead of the app', async () => {
  deployedPage(() => json({ error: 'down' }, 500), '/careers');
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Could not check your sign-in.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument();
});

test('#452: a failed session check at / still shows the public Home page', async () => {
  deployedPage(() => json({ error: 'down' }, 500));
  render(<App />);
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Full-stack engineer' }),
  ).toBeInTheDocument();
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

test('the menu has one Profile item instead of the five profile items, after Home and Today', () => {
  emptyLists();
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const labels = within(menu)
    .getAllByRole('link')
    .map((link) => link.textContent);
  expect(labels.slice(0, 3)).toEqual(['Home', 'Today', 'Profile']);
  for (const gone of ['Education', 'Career', 'Projects', 'Skills', 'Certifications']) {
    expect(labels).not.toContain(gone);
  }
  // It points at the first tab, whose address is unchanged.
  expect(within(menu).getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'href',
    '/educations',
  );
});

test('Profile is marked on all five areas, each tab opens its list, and the old addresses still work', async () => {
  emptyLists();
  window.history.replaceState(null, '', '/educations');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  const tabs = await screen.findByRole('navigation', { name: 'Profile sections' });
  for (const [tab, path] of [
    ['Education', '/educations'],
    ['Career', '/careers'],
    ['Projects', '/projects'],
    ['Skills', '/skills'],
    ['Certifications', '/certifications'],
  ] as const) {
    fireEvent.click(within(tabs).getByRole('link', { name: tab }));
    expect(window.location.pathname).toBe(path);
    expect(within(tabs).getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
    expect(within(menu).getByRole('link', { name: 'Profile' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }
  // Another area's page does not mark Profile.
  fireEvent.click(within(menu).getByRole('link', { name: 'Timeline' }));
  expect(within(menu).getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current');
});

test('add and edit pages keep the tab bar and mark their own tab', async () => {
  emptyLists();
  for (const path of ['/skills/new', '/careers/7/edit']) {
    window.history.replaceState(null, '', path);
    const { unmount } = render(<App />);
    const tabs = await screen.findByRole('navigation', { name: 'Profile sections' });
    const current = within(tabs)
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page')
      .map((link) => link.textContent);
    expect(current).toEqual([path.startsWith('/skills') ? 'Skills' : 'Career']);
    expect(
      within(screen.getByRole('navigation', { name: 'Main menu' })).getByRole('link', {
        name: 'Profile',
      }),
    ).toHaveAttribute('aria-current', 'page');
    unmount();
  }
});

test('the phone bottom bar has four tabs and a More sheet with the other pages (#363)', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/');
  render(<App />);
  const bar = screen.getByRole('navigation', { name: 'Quick menu' });
  expect(
    within(bar)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Home', 'Today', 'Profile', 'Letters']);
  fireEvent.click(within(bar).getByRole('button', { name: 'More' }));
  const more = await screen.findByRole('navigation', { name: 'More pages' });
  expect(
    within(more)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual([
    'Timeline',
    'Postings',
    'Resume',
    'Share',
    'Branding',
    'Themes',
    'Dashboard',
    'Level',
    'Settings',
  ]);
  fireEvent.click(within(more).getByRole('link', { name: 'Settings' }));
  expect(window.location.pathname).toBe('/settings');
});

test('#452: Home stays marked in the menu on its edit page', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/home/edit');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Edit Home' })).toBeInTheDocument();
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  expect(within(menu).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
});

test('the Profile tab stays marked on a Profile area page (#363)', () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/skills');
  render(<App />);
  const bar = screen.getByRole('navigation', { name: 'Quick menu' });
  expect(within(bar).getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
