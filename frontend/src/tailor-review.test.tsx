import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import { diffCounts, diffLines, diffRows } from './tailor-diff';
import { markdownPrintHtml } from './tailor-print';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

// Names here are made up for the test.

test('the line diff keeps common lines, marks removed and added ones, and ignores blank lines', () => {
  const ops = diffLines('# Jane\n\n- SQL\n- Java\n- Go\n', '# Jane\n- Node.js\n- SQL\n- Go  \n');
  expect(ops).toEqual([
    { type: 'same', text: '# Jane' },
    { type: 'add', text: '- Node.js' },
    { type: 'same', text: '- SQL' },
    { type: 'remove', text: '- Java' },
    { type: 'same', text: '- Go' },
  ]);
  expect(diffCounts(ops)).toEqual({ added: 1, removed: 1, same: 3 });
  expect(diffLines('', 'a')).toEqual([{ type: 'add', text: 'a' }]);
  expect(diffLines('a', '')).toEqual([{ type: 'remove', text: 'a' }]);
  expect(diffLines('a\r\nb', 'a\nb').every((op) => op.type === 'same')).toBe(true);
});

test('a run of changes is paired into rows, the extra lines stand alone', () => {
  const rows = diffRows(diffLines('keep\nold 1\nold 2\nold 3\nend', 'keep\nnew 1\nend'));
  expect(rows).toEqual([
    { kind: 'same', text: 'keep' },
    { kind: 'change', left: 'old 1', right: 'new 1' },
    { kind: 'change', left: 'old 2', right: null },
    { kind: 'change', left: 'old 3', right: null },
    { kind: 'same', text: 'end' },
  ]);
});

test('very long texts are shown as replaced instead of building a huge table', () => {
  const many = Array.from({ length: 3001 }, (_, i) => `line ${String(i)}`).join('\n');
  const ops = diffLines(many, 'x');
  expect(ops.filter((op) => op.type === 'remove')).toHaveLength(3001);
  expect(ops.filter((op) => op.type === 'add')).toHaveLength(1);
});

test('the print page escapes text, keeps headings with their content and links only to web addresses', () => {
  const html = markdownPrintHtml(
    '# Jane <b>Doe</b>\n\n## Skills\n\n- **Node.js** and [site](https://example.com)\n- [bad](javascript:alert(1))\n\n<script>alert(1)</script>',
    'Acme resume',
  );
  expect(html).toContain('<title>Acme resume</title>');
  expect(html).toContain('<h1>Jane &lt;b&gt;Doe&lt;/b&gt;</h1>');
  expect(html).toContain('<h2>Skills</h2>');
  expect(html).toContain('<strong>Node.js</strong>');
  expect(html).toMatch(/href="https:\/\/example\.com\/?"/);
  expect(html).not.toContain('javascript:');
  expect(html).not.toContain('<script>');
  expect(html).toContain('&lt;script&gt;');
  expect(html).toMatch(/h1 \{[^}]*break-after: avoid/);
  expect(html).toMatch(/h2 \{[^}]*break-after: avoid/);
  expect(html).toMatch(/h3 \{[^}]*break-after: avoid/);
  expect(html).toMatch(/li \{[^}]*break-inside: avoid/);
  expect(html).toContain('@page { size: A4; margin: 18mm; }');
});

const variant = {
  id: 3,
  body: '# Jane Doe\n- Built Node.js APIs\n- Tuned SQL',
  coverage: [
    {
      item: 'SQL',
      list: 'requirements',
      status: 'covered',
      evidence: 'Tuned SQL',
      projectId: null,
    },
    { item: 'Rust', list: 'preferred', status: 'not', evidence: null, projectId: null },
  ],
  createdAt: '2026-12-16T01:00:00Z',
  updatedAt: 'x',
};

function serve(resume: string | null = '# Jane Doe\n- Java services\n- Tuned SQL') {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      const json = (data: object) => Promise.resolve(new Response(JSON.stringify(data)));
      if (url === '/api/health') return json({ today: '2026-12-16' });
      if (url === '/api/applications')
        return json({
          applications: [{ id: 7, companyName: 'Acme', position: 'Backend', status: 'drafting' }],
        });
      if (url === '/api/projects') return json({ projects: [] });
      if (url === '/api/home')
        return json({ headline: null, introduction: null, resume, updatedAt: null });
      if (url === '/api/applications/7/resume-variants') return json({ variants: [variant] });
      return Promise.resolve(
        new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 }),
      );
    }),
  );
}

test('the review shows the changes against the Home resume and the coverage with not covered first', async () => {
  serve();
  window.history.pushState({}, '', '/applications/7/tailor/review/3');
  render(<App />);
  const changes = await screen.findByRole('list', { name: 'Changes' });
  expect(
    within(changes)
      .getByText(/Java services/)
      .closest('del'),
  ).toBeTruthy();
  expect(
    within(changes)
      .getByText(/Built Node\.js APIs/)
      .closest('ins'),
  ).toBeTruthy();
  expect(within(changes).getByText('- Tuned SQL')).toBeTruthy();
  expect(screen.getByText('Version 1 · 1 added, 1 removed, 2 unchanged')).toBeTruthy();
  const report = screen.getByRole('region', { name: 'Coverage report' });
  expect(within(report).getAllByRole('listitem')[0]?.textContent).toContain('Rust');
  expect(screen.getByRole('heading', { level: 1, name: 'Review Acme resume' })).toBeTruthy();
});

test('Print writes the variant into a new window; a blocked window is explained', async () => {
  serve();
  window.history.pushState({}, '', '/applications/7/tailor/review/3');
  render(<App />);
  const user = userEvent.setup();
  const win = { document: { write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn() };
  const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
  await user.click(await screen.findByRole('button', { name: 'Print or save as PDF' }));
  expect(win.document.write).toHaveBeenCalledWith(expect.stringContaining('Built Node.js APIs'));
  expect(win.print).toHaveBeenCalled();
  open.mockReturnValue(null);
  await user.click(screen.getByRole('button', { name: 'Print or save as PDF' }));
  expect(await screen.findByText(/blocked the print window/)).toBeTruthy();
});

test('an empty Home resume says every line is new, and an unknown version is reported', async () => {
  serve(null);
  window.history.pushState({}, '', '/applications/7/tailor/review/3');
  const first = render(<App />);
  expect(await screen.findByText('The Home resume is empty, so every line is new.')).toBeTruthy();
  first.unmount();
  serve();
  window.history.pushState({}, '', '/applications/7/tailor/review/99');
  render(<App />);
  expect(await screen.findByText('Version not found. It may already be deleted.')).toBeTruthy();
});
