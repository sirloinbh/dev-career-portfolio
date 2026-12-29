import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, onTestFinished, test, vi } from 'vitest';

import { App } from './app';
import { UNDO_MS } from './components/toasts/toasts';
import { preloadPages } from './pages';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Names here are made up for the test.

type Link = {
  id: number;
  label: string;
  counts: Record<string, number>;
  createdAt: string;
  revokedAt: string | null;
  companyThemeId?: number | null;
  resumeVariantId?: number | null;
};

const blog = { id: 4, platform: 'blog', label: 'Dev blog', url: 'https://blog.example.com' };

const sharedTokens = (background: string) => {
  const set = (bg: string, fg: string) => ({
    background: bg,
    foreground: fg,
    card: bg,
    cardForeground: fg,
    popover: bg,
    popoverForeground: fg,
    primary: '#0a4fd6',
    primaryForeground: '#ffffff',
    secondary: bg,
    secondaryForeground: fg,
    muted: bg,
    mutedForeground: fg,
    accent: bg,
    accentForeground: fg,
    border: '#cccccc',
    input: '#cccccc',
    ring: '#0a4fd6',
  });
  return {
    version: 1,
    light: set(background, '#111111'),
    dark: set('#101010', '#f5f5f5'),
    radius: 12,
    density: 'loose',
    font: { name: 'Lora', generic: 'serif' },
  };
};

function serve(
  links: Link[],
  sharedBranding: object[] = [],
  shared: { companyTheme?: object | null; resumeVariant?: object | null } = {},
) {
  const posts: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-11-05' });
      if (url === '/api/branding-links')
        return json({ brandingLinks: [{ ...blog, sortOrder: 0 }] });
      if (url === '/api/projects')
        return json({
          projects: [
            { id: 7, name: 'Settlement', startDate: '2024-05-01', endDate: null, skillIds: [] },
          ],
        });
      if (url === '/api/careers' || url === '/api/educations' || url === '/api/certifications')
        return json({ [url.slice(5)]: [] });
      if (url === '/api/company-themes')
        return json({
          companyThemes: [
            {
              id: 5,
              applicationId: 3,
              homepageUrl: 'https://www.acme.example.com',
              tokens: sharedTokens('#ffffff'),
              extractedTokens: null,
              sourceNotes: [],
              createdAt: 'x',
              updatedAt: 'x',
            },
          ],
        });
      if (url === '/api/applications')
        return json({
          applications: [{ id: 3, companyName: 'Acme', position: 'Backend', status: 'drafting' }],
        });
      if (url === '/api/applications/3/resume-variants')
        return json({
          variants: [
            {
              id: 9,
              body: '# Tailored',
              coverage: [],
              createdAt: '2026-12-10T09:00:00Z',
              updatedAt: 'x',
            },
          ],
        });
      if (url === '/api/share-links' && init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) });
        return json({ shareLink: links[0], token: 'T'.repeat(43) }, 201);
      }
      if (url === '/api/share-links/1/revoke') {
        posts.push({ url, body: null });
        const link = links[0];
        if (link) link.revokedAt = '2026-11-06T00:00:00Z';
        return json({ shareLink: link });
      }
      if (url === '/api/share-links/1/restore') {
        posts.push({ url, body: null });
        const link = links[0];
        if (link) link.revokedAt = null;
        return json({ shareLink: link });
      }
      if (url === '/api/share-links') return json({ shareLinks: links });
      if (url === `/api/share/${'T'.repeat(43)}`)
        return json({
          careers: [],
          projects: [
            {
              id: 7,
              name: 'Settlement',
              organization: null,
              startDate: '2024-05-01',
              endDate: null,
              role: 'Backend',
              summary: 'Payments',
              contributions: null,
              repositoryUrl: 'https://github.com/acme/settlement',
              serviceUrl: null,
              skills: ['TypeScript'],
            },
          ],
          educations: [],
          certifications: [],
          brandingLinks: sharedBranding,
          companyTheme: shared.companyTheme ?? null,
          resumeVariant: shared.resumeVariant ?? null,
        });
      if (url.startsWith('/api/share/')) return json({ error: 'Share link not found' }, 404);
      return json({ error: 'unexpected ' + url }, 500);
    }),
  );
  return posts;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

const link = (over: Partial<Link> = {}): Link => ({
  id: 1,
  label: 'For Acme',
  counts: { careers: 0, projects: 1, educations: 0, certifications: 0, brandingLinks: 0 },
  createdAt: '2026-11-05T09:00:00Z',
  revokedAt: null,
  ...over,
});

test('creating a link sends the chosen items and shows the link once', async () => {
  const posts = serve([link()]);
  window.history.pushState({}, '', '/share');
  render(<App />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/Name of the link/), 'For Acme');
  await user.click(await screen.findByRole('checkbox', { name: 'Settlement' }));
  await user.click(screen.getByRole('button', { name: 'Create link' }));
  await waitFor(() =>
    expect(posts[0]?.body).toEqual({
      label: 'For Acme',
      careers: [],
      projects: [7],
      educations: [],
      certifications: [],
      brandingLinks: [],
      companyThemeId: null,
      resumeVariantId: null,
    }),
  );
  const shown = await screen.findByLabelText<HTMLInputElement>('Share link');
  expect(shown.value).toBe(`${window.location.origin}/share/${'T'.repeat(43)}`);
  // The result is far above the button, so the focus and the message lead there (#535).
  await waitFor(() => expect(document.activeElement).toBe(shown));
  expect(shown.selectionEnd).toBe(shown.value.length);
  expect(
    screen.getAllByRole('status').some((region) => region.textContent === 'Link created.'),
  ).toBe(true);
});

test('turning a link off is sent at once', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const posts = serve([link()]);
    window.history.pushState({}, '', '/share');
    render(<App />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Turn off For Acme' }));
    // No wait: closing the tab now leaves the link off (#519).
    expect(posts.map((p) => p.url)).toEqual(['/api/share-links/1/revoke']);
    expect(await screen.findByRole('button', { name: 'Undo turning off For Acme' })).toBeTruthy();
    await vi.advanceTimersByTimeAsync(UNDO_MS + 100);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Undo turning off For Acme' })).toBeNull(),
    );
    expect(screen.getByText(/Turned off$/)).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

test('Undo turns the link back on', async () => {
  const posts = serve([link()]);
  window.history.pushState({}, '', '/share');
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Turn off For Acme' }));
  await user.click(await screen.findByRole('button', { name: 'Undo turning off For Acme' }));
  expect(await screen.findByRole('button', { name: 'Turn off For Acme' })).toBeTruthy();
  expect(posts.map((p) => p.url)).toEqual([
    '/api/share-links/1/revoke',
    '/api/share-links/1/restore',
  ]);
});

test('the preview lists the picked items, and a created link can be copied or shared', async () => {
  serve([link()]);
  const writeText = vi.fn().mockResolvedValue(undefined);
  const share = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'clipboard');
  });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  window.history.pushState({}, '', '/share');
  render(<App />);
  const preview = await screen.findByRole('complementary', {
    name: 'Preview of what the link shows',
  });
  expect(within(preview).getByText(/Pick items/)).toBeTruthy();
  await user.click(await screen.findByRole('checkbox', { name: 'Settlement' }));
  expect(within(preview).getByText('Settlement')).toBeTruthy();
  expect(within(preview).getByText('Shared portfolio')).toBeTruthy();
  await user.type(screen.getByLabelText(/Name of the link/), 'For Acme');
  await user.click(screen.getByRole('button', { name: 'Create link' }));
  const url = `${window.location.origin}/share/${'T'.repeat(43)}`;
  await user.click(await screen.findByRole('button', { name: 'Copy' }));
  expect(writeText).toHaveBeenCalledWith(url);
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Share' }));
  expect(share).toHaveBeenCalledWith({ title: 'My portfolio', url });
  await user.click(screen.getByRole('button', { name: 'QR code' }));
  expect(await screen.findByRole('img', { name: 'QR code of the share link' })).toBeTruthy();
});

test('the public page shows the shared items without the sign-in or the app menu', async () => {
  serve([]);
  window.history.pushState({}, '', `/share/${'T'.repeat(43)}`);
  render(<App />);
  const main = await screen.findByRole('main');
  expect(await within(main).findByRole('heading', { name: 'Shared portfolio' })).toBeTruthy();
  expect(within(main).getByText('Settlement')).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
  // A project's links are real links that open safely; the missing website shows nothing.
  const repo = within(main).getByRole('link', { name: /^Repository/ });
  expect(repo).toHaveAttribute('href', 'https://github.com/acme/settlement');
  expect(repo).toHaveAttribute('rel', 'noopener noreferrer');
  expect(within(main).queryByRole('link', { name: /^Website/ })).toBeNull();
});

test('a wrong or turned-off link says so', async () => {
  serve([]);
  window.history.pushState({}, '', `/share/${'x'.repeat(43)}`);
  render(<App />);
  expect(await screen.findByText('This link does not work')).toBeTruthy();
});

test('a link can share the branding links, and the public page shows them only then', async () => {
  const posts = serve([link()], [blog]);
  window.history.pushState({}, '', '/share');
  const view = render(<App />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/Name of the link/), 'For Acme');
  await user.click(await screen.findByRole('checkbox', { name: 'Dev blog' }));
  await user.click(screen.getByRole('button', { name: 'Create link' }));
  await waitFor(() =>
    expect(posts[0]?.body).toMatchObject({ label: 'For Acme', brandingLinks: [4] }),
  );
  view.unmount();

  window.history.pushState({}, '', `/share/${'T'.repeat(43)}`);
  render(<App />);
  const main = await screen.findByRole('main');
  const section = await within(main).findByRole('region', { name: 'Links' });
  expect(within(section).getByText('Dev blog')).toBeTruthy();
  expect(within(section).getByText('Blog')).toBeTruthy();
  expect(
    within(section)
      .getByRole('link', { name: /blog\.example\.com/ })
      .getAttribute('href'),
  ).toBe('https://blog.example.com/');
});

test('the public page has no Links section when no link was shared', async () => {
  serve([]);
  window.history.pushState({}, '', `/share/${'T'.repeat(43)}`);
  render(<App />);
  const main = await screen.findByRole('main');
  await within(main).findByRole('heading', { name: 'Shared portfolio' });
  expect(within(main).queryByRole('region', { name: 'Links' })).toBeNull();
});

test('the Share screen sends the chosen theme and tailored resume variant', async () => {
  const posts = serve([link({ companyThemeId: 5, resumeVariantId: 9 })]);
  window.history.pushState({}, '', '/share');
  render(<App />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/Name of the link/), 'For Acme');
  // The variant list waits for an application, and a link of only a variant is allowed.
  const variant = screen.getByLabelText('Tailored resume');
  expect(variant).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Create link' })).toBeDisabled();
  await user.selectOptions(await screen.findByLabelText('Company theme'), 'acme.example.com');
  await user.selectOptions(screen.getByLabelText('Application'), 'Acme · Backend');
  await waitFor(() => expect(variant).toBeEnabled());
  await user.selectOptions(await screen.findByLabelText('Tailored resume'), '9');
  const preview = screen.getByRole('complementary', { name: 'Preview of what the link shows' });
  expect(within(preview).getByText('acme.example.com')).toBeTruthy();
  expect(within(preview).getByText('Tailored resume included')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Create link' }));
  await waitFor(() =>
    expect(posts[0]?.body).toMatchObject({
      label: 'For Acme',
      projects: [],
      companyThemeId: 5,
      resumeVariantId: 9,
    }),
  );
  expect(await screen.findByText(/Tailored resume · Company theme/)).toBeTruthy();
});

test('the public page applies the theme to its own wrapper only and shows the tailored resume', async () => {
  serve([], [], {
    companyTheme: { tokens: sharedTokens('#fafaf0') },
    resumeVariant: { id: 9, body: '# Tailored for Acme\n\nBuilt the payments core.' },
  });
  window.history.pushState({}, '', `/share/${'T'.repeat(43)}`);
  const { container } = render(<App />);
  const main = await screen.findByRole('main');
  const resume = await within(main).findByRole('region', { name: 'Resume' });
  expect(within(resume).getByText('Tailored for Acme')).toBeTruthy();
  expect(within(resume).getByText('Built the payments core.')).toBeTruthy();
  const themed = container.querySelector<HTMLElement>('[data-company-theme]');
  expect(themed).not.toBeNull();
  expect(themed?.contains(main)).toBe(true);
  expect(themed?.style.getPropertyValue('--background')).toBe('#fafaf0');
  expect(themed?.style.getPropertyValue('--radius')).toBe('12px');
  // The page, not the app: nothing outside the wrapper carries the variables.
  expect(document.documentElement.style.getPropertyValue('--background')).toBe('');
  expect(document.querySelector('link[href*="fonts.googleapis.com"][href*="Lora"]')).not.toBeNull();
});

test('the public page without a theme or variant keeps the normal look and has no Resume section', async () => {
  serve([]);
  window.history.pushState({}, '', `/share/${'T'.repeat(43)}`);
  const { container } = render(<App />);
  const main = await screen.findByRole('main');
  await within(main).findByRole('heading', { name: 'Shared portfolio' });
  expect(container.querySelector('[data-company-theme]')).toBeNull();
  expect(within(main).queryByRole('region', { name: 'Resume' })).toBeNull();
});
