import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import {
  type ColourSet,
  type CompanyTheme,
  contrastRatio,
  contrastWarnings,
  fontHref,
  themeName,
  themeStyle,
  type ThemeTokens,
} from './company-theme-data';
import { preloadPages } from './pages';
import { must } from './test/must';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Made-up pages and colours only.

const light: ColourSet = {
  background: '#ffffff',
  foreground: '#111111',
  card: '#ffffff',
  cardForeground: '#111111',
  popover: '#ffffff',
  popoverForeground: '#111111',
  primary: '#0a66ff',
  primaryForeground: '#ffffff',
  secondary: '#f0f0f0',
  secondaryForeground: '#111111',
  muted: '#f0f0f0',
  mutedForeground: '#555555',
  accent: '#e8f0ff',
  accentForeground: '#111111',
  border: '#dddddd',
  input: '#dddddd',
  ring: '#0a66ff',
};
const dark: ColourSet = {
  ...light,
  background: '#101010',
  card: '#101010',
  popover: '#101010',
  foreground: '#f5f5f5',
  cardForeground: '#f5f5f5',
  popoverForeground: '#f5f5f5',
  secondary: '#222222',
  muted: '#222222',
  secondaryForeground: '#f5f5f5',
  mutedForeground: '#aaaaaa',
  accentForeground: '#f5f5f5',
  accent: '#1a2a4a',
  border: '#333333',
  input: '#333333',
};
const tokens: ThemeTokens = {
  version: 1,
  light,
  dark,
  radius: 8,
  density: 'normal',
  font: { name: 'Inter', generic: 'sans' },
};
const theme = (over: Partial<CompanyTheme> = {}): CompanyTheme => ({
  id: 1,
  applicationId: null,
  homepageUrl: 'https://www.acme.example/',
  tokens,
  extractedTokens: tokens,
  sourceNotes: ['Brand colour from the theme-color meta tag'],
  createdAt: '2026-12-16T00:00:00Z',
  updatedAt: '2026-12-16T00:00:00Z',
  ...over,
});

function serve(
  initial: CompanyTheme[],
  extracted?: { companyTheme: CompanyTheme | null; notes: string[] },
) {
  let themes = [...initial];
  const writes: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-12-16' });
      // #493: a user with saved settings goes straight to the app.
      if (url === '/api/settings')
        return json({
          settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
          saved: true,
        });
      if (url === '/api/company-themes' && method === 'GET') return json({ companyThemes: themes });
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      writes.push({ method, url, body });
      if (url === '/api/company-themes/extract' && method === 'POST') {
        if (extracted?.companyTheme) themes = [extracted.companyTheme, ...themes];
        return json({
          companyTheme: extracted?.companyTheme ?? null,
          adjustments: [],
          notes: extracted?.notes ?? [],
        });
      }
      const id = Number(url.split('/').pop());
      if (method === 'PUT') {
        // The server repairs a low-contrast text colour; here it moves the light text to black.
        const sent = body?.['tokens'] as ThemeTokens;
        const repaired =
          sent.light.foreground === '#fefefe'
            ? { ...sent, light: { ...sent.light, foreground: '#000000' } }
            : sent;
        const saved = theme({ id, tokens: repaired, updatedAt: '2026-12-17T00:00:00Z' });
        themes = themes.map((t) => (t.id === id ? saved : t));
        const adjustments =
          repaired === sent
            ? []
            : [{ mode: 'light', token: 'foreground', from: '#fefefe', to: '#000000' }];
        return json({ companyTheme: saved, adjustments });
      }
      if (method === 'DELETE') {
        themes = themes.filter((t) => t.id !== id);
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

test('contrast ratios and warnings follow the decision record', () => {
  expect(Math.round(contrastRatio('#000000', '#ffffff'))).toBe(21);
  expect(contrastWarnings(light)).toEqual([]);
  const pale = { ...light, foreground: '#fefefe' };
  expect(contrastWarnings(pale).map((w) => [w.foreground, w.background, w.ratio, w.min])).toEqual([
    ['foreground', 'background', 1, 4.5],
  ]);
});

test('a theme becomes scoped CSS variables and one font stylesheet', () => {
  const style = themeStyle({ ...tokens, radius: 12, density: 'loose' }, 'dark') as Record<
    string,
    string
  >;
  expect(style['--background']).toBe('#101010');
  expect(style['--primary']).toBe('#0a66ff');
  // The base styles read the --color-* names (#536).
  const dark = tokens.dark;
  expect(style['--color-foreground']).toBe(dark.foreground);
  expect(style['--color-muted-foreground']).toBe(dark.mutedForeground);
  expect(style['--color-border']).toBe(dark.border);
  expect(style['--color-ring']).toBe(dark.ring);
  expect(style['--radius']).toBe('12px');
  expect(style['--font-family-sans']).toMatch(/^"Inter", /);
  expect(style['--section-gap']).toBe('1.875rem');
  // Status colours are never part of a theme.
  expect(style['--destructive']).toBeUndefined();
  expect(fontHref(tokens)).toBe(
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap',
  );
  expect(fontHref({ ...tokens, font: { name: null, generic: 'sans' } })).toBeNull();
  expect(themeName(theme())).toBe('acme.example');
});

test('a saved theme shows its values, its notes and a preview in the theme', async () => {
  serve([theme()]);
  window.history.pushState({}, '', '/company-themes');
  render(<App />);
  expect(await screen.findByRole('list', { name: 'Light colours' })).toBeTruthy();
  expect(screen.getByText('Brand colour from the theme-color meta tag')).toBeTruthy();
  const preview = screen.getByRole('group', { name: 'Preview in light mode' });
  expect(preview.style.getPropertyValue('--primary')).toBe('#0a66ff');
  expect(preview.style.getPropertyValue('--radius')).toBe('8px');
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(
    screen
      .getByRole('group', { name: 'Preview in dark mode' })
      .style.getPropertyValue('--background'),
  ).toBe('#101010');
  expect(screen.queryByRole('list', { name: 'Contrast warnings' })).toBeNull();
});

test('a low-contrast colour warns, the save shows what the server adjusted, and reset restores the extraction', async () => {
  const writes = serve([theme()]);
  window.history.pushState({}, '', '/company-themes');
  render(<App />);
  const user = userEvent.setup();
  await screen.findByRole('list', { name: 'Light colours' });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save theme' }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Text'), { target: { value: '#fefefe' } });
  const warnings = await screen.findByRole('list', { name: 'Contrast warnings' });
  expect(
    within(warnings).getByText('Light: Text on background is 1:1 and needs 4.5:1'),
  ).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Save theme' }));
  expect(
    await screen.findByText('Theme saved. 1 colours were adjusted to meet contrast.'),
  ).toBeTruthy();
  const put = must(writes.find((w) => w.method === 'PUT'));
  expect(put.url).toBe('/api/company-themes/1');
  expect((put.body as { tokens: ThemeTokens }).tokens.light.foreground).toBe('#fefefe');
  expect(
    within(screen.getByRole('list', { name: 'Adjusted colours' })).getByText(
      /text moved from #fefefe to #000000/,
    ),
  ).toBeTruthy();

  // The extraction is still the first reading, so a reset brings it back and can be saved.
  await user.click(screen.getByRole('button', { name: 'Reset to extracted values' }));
  expect(screen.getByLabelText<HTMLInputElement>('Text').value).toBe('#111111');
});

test('a homepage is read and its theme is selected; a page with no colour shows why', async () => {
  const writes = serve([], {
    companyTheme: theme({ id: 7, homepageUrl: 'https://beta.example/' }),
    notes: [],
  });
  window.history.pushState({}, '', '/company-themes');
  render(<App />);
  const user = userEvent.setup();
  expect(await screen.findByText('No themes yet')).toBeTruthy();
  await user.type(screen.getByLabelText('Company homepage'), ' https://beta.example/ ');
  await user.click(screen.getByRole('button', { name: 'Read homepage' }));
  expect(await screen.findByText('Theme read from the homepage.')).toBeTruthy();
  expect(writes[0]?.body).toEqual({ homepageUrl: 'https://beta.example/' });
  expect(await screen.findByRole('list', { name: 'Light colours' })).toBeTruthy();
  expect(screen.getByLabelText<HTMLSelectElement>('Theme').value).toBe('7');
});

test('a page with no usable colour saves nothing and says so', async () => {
  serve([], {
    companyTheme: null,
    notes: ['No usable colour found; the default theme stays'],
  });
  window.history.pushState({}, '', '/company-themes');
  render(<App />);
  const user = userEvent.setup();
  await screen.findByText('No themes yet');
  await user.type(screen.getByLabelText('Company homepage'), 'https://plain.example/');
  await user.click(screen.getByRole('button', { name: 'Read homepage' }));
  expect(await screen.findByText('No usable colour found; the default theme stays')).toBeTruthy();
  expect(screen.getByText('No themes yet')).toBeTruthy();
});

test('a theme is deleted after a confirmation', async () => {
  const writes = serve([theme()]);
  window.history.pushState({}, '', '/company-themes');
  render(<App />);
  const user = userEvent.setup();
  await screen.findByRole('list', { name: 'Light colours' });
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('No themes yet')).toBeTruthy();
  expect(writes.some((w) => w.method === 'DELETE' && w.url === '/api/company-themes/1')).toBe(true);
});
