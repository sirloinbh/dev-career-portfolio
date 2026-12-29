import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { DraftError, type DraftStream } from './ai-draft';
import { App } from './app';
import { preloadPages } from './pages';
import {
  buildVariantPrompt,
  cleanCoverage,
  coverageMarker,
  type ResumeVariant,
  splitVariant,
} from './tailor-resume-data';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

// Names here are made up for the test.

const coverageJson = JSON.stringify([
  {
    item: 'SQL',
    list: 'requirements',
    status: 'covered',
    evidence: 'Tuned SQL queries',
    projectId: 5,
  },
  { item: 'Rust', list: 'preferred', status: 'not', evidence: null, projectId: null },
  {
    item: 'Node.js',
    list: 'requirements',
    status: 'partly',
    evidence: 'Built APIs',
    projectId: 99,
  },
]);
const answerText = `# Jane Doe\n\n- Built APIs\n${coverageMarker}\n\`\`\`json\n${coverageJson}\n\`\`\``;

test('the answer is split into the resume and the coverage report; a bad report is an empty list', () => {
  const split = splitVariant(answerText);
  expect(split.body).toBe('# Jane Doe\n\n- Built APIs');
  expect(split.coverage.map((c) => [c.item, c.status, c.projectId])).toEqual([
    ['SQL', 'covered', 5],
    ['Rust', 'not', null],
    ['Node.js', 'partly', 99],
  ]);
  expect(splitVariant('# Only a resume')).toEqual({ body: '# Only a resume', coverage: [] });
  expect(splitVariant(`# R\n${coverageMarker}\nnot json [`).coverage).toEqual([]);
  expect(
    splitVariant(
      `# R\n${coverageMarker}\n[{"item":"x","list":"other","status":"covered"},{"item":"ok","list":"requirements","status":"maybe"}]`,
    ).coverage,
  ).toEqual([]);
});

test('unknown project links are dropped before saving, and a not-covered item carries nothing', () => {
  const { items, dropped } = cleanCoverage(
    [
      { item: 'a', list: 'requirements', status: 'covered', evidence: 'line', projectId: 5 },
      { item: 'b', list: 'requirements', status: 'partly', evidence: 'line', projectId: 99 },
      { item: 'c', list: 'preferred', status: 'not', evidence: 'x', projectId: 5 },
    ],
    new Set([5]),
  );
  expect(dropped).toBe(1);
  expect(items.map((i) => [i.projectId, i.evidence])).toEqual([
    [5, 'line'],
    [null, 'line'],
    [null, null],
  ]);
});

test('the prompt carries the rules, the lists and the base resume', () => {
  const prompt = buildVariantPrompt('# Base', { requirements: ['Node.js'], preferred: [] });
  expect(prompt).toMatch(/never invent experience/);
  expect(prompt).toContain('- Node.js');
  expect(prompt).toContain('(none)');
  expect(prompt).toContain('# Base');
  expect(prompt).toContain(coverageMarker);
});

const saved = {
  source: 'pasted',
  postingText: 't',
  requirements: ['SQL', 'Node.js'],
  preferred: ['Rust'],
  duties: [],
  fetchedAt: 'x',
  updatedAt: 'y',
};

function serve(options: {
  tailoring?: object | null;
  resume?: string | null;
  versions?: ResumeVariant[];
}) {
  let versions = [...(options.versions ?? [])];
  type Sent = { body: string; coverage: { projectId: number | null }[] };
  const writes: { method: string; url: string; body: Sent | null }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-12-16' });
      if (url === '/api/applications')
        return json({
          applications: [{ id: 7, companyName: 'Acme', position: 'Backend', status: 'drafting' }],
        });
      if (url === '/api/projects')
        return json({
          projects: [
            { id: 5, name: 'Billing', startDate: '2024-01-01', endDate: null, skillIds: [] },
          ],
        });
      if (url === '/api/applications/7/tailoring')
        return json({
          postingUrl: null,
          tailoring: options.tailoring === undefined ? saved : options.tailoring,
        });
      if (url === '/api/home')
        return json({
          headline: null,
          introduction: null,
          resume: options.resume === undefined ? '# Base resume' : options.resume,
          updatedAt: null,
        });
      if (url === '/api/applications/7/resume-variants' && method === 'GET')
        return json({ variants: versions });
      const body = init?.body ? (JSON.parse(String(init.body)) as Sent) : null;
      writes.push({ method, url, body });
      if (method === 'POST') {
        const created = {
          id: 20 + versions.length,
          body: body?.body ?? '',
          coverage: body?.coverage ?? [],
          createdAt: '2026-12-16T01:00:00Z',
          updatedAt: '2026-12-16T01:00:00Z',
        } as ResumeVariant;
        versions = [created, ...versions];
        return json({ variant: created }, 201);
      }
      if (method === 'PUT') {
        versions = versions.map((v) =>
          url.endsWith(`/${String(v.id)}`) ? { ...v, body: body?.body ?? v.body } : v,
        );
        return json({ variant: versions[0] });
      }
      if (method === 'DELETE') {
        versions = versions.filter((v) => !url.endsWith(`/${String(v.id)}`));
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return json({ error: 'unexpected' }, 500);
    }),
  );
  return writes;
}

const stream =
  (text: string): DraftStream =>
  (_prompt, { onText, onTool }) => {
    onTool('list_projects');
    onText(text);
    return Promise.resolve();
  };

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';

import { TailorResumeScreen } from './tailor-resume';

function renderScreen(source?: DraftStream) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/applications/7/tailor/resume']}>
        <Routes>
          <Route
            path="/applications/:id/tailor/resume"
            element={<TailorResumeScreen stream={source} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('the resume streams in, is split with its coverage (not covered first), and is saved as a new version without the unknown project', async () => {
  const writes = serve({});
  renderScreen(stream(answerText));
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Write tailored resume' }));
  const editor = await screen.findByLabelText<HTMLTextAreaElement>('Tailored resume');
  expect(editor.value).toBe('# Jane Doe\n\n- Built APIs');
  const report = screen.getByRole('region', { name: 'Coverage report' });
  expect(within(report).getByText('1 covered, 1 partly, 1 not covered')).toBeTruthy();
  const items = within(report).getAllByRole('listitem');
  expect(items[0]?.textContent).toContain('Rust');
  expect(within(report).getByText('Project: Billing')).toBeTruthy();

  await user.type(editor, '\n- Led the team');
  await user.click(screen.getByRole('button', { name: 'Save as new version' }));
  expect(
    await screen.findByText(/Saved\. 1 project link that no stored project matches was removed\./),
  ).toBeTruthy();
  const post = writes.find((w) => w.method === 'POST');
  expect(post?.body?.body).toBe('# Jane Doe\n\n- Built APIs\n- Led the team');
  expect(post?.body?.coverage.map((c) => c.projectId)).toEqual([5, null, null]);
  expect(await screen.findByRole('list', { name: 'Versions' })).toBeTruthy();
});

test('a status region says when the draft starts and when it is ready (#539)', async () => {
  serve({});
  let release: () => void = () => undefined;
  renderScreen((_prompt, { onText }) => {
    onText(answerText);
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Write tailored resume' }));
  const region = await screen.findByText('Writing the draft…');
  expect(region).toHaveAttribute('role', 'status');
  release();
  // The same element changes its text; a new one would often not be announced.
  await waitFor(() => expect(region).toHaveTextContent('The draft is ready to edit below.'));
});

test('Stop keeps what arrived as an editable draft', async () => {
  serve({});
  let release: () => void = () => undefined;
  const slow: DraftStream = (_prompt, { onText, signal }) =>
    new Promise<void>((resolve) => {
      onText('# Partial resume');
      release = resolve;
      signal.addEventListener('abort', () => resolve());
    });
  renderScreen(slow);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Write tailored resume' }));
  await user.click(await screen.findByRole('button', { name: 'Stop' }));
  expect(
    await screen.findByText(/Stopped\. The text received so far is kept below\./),
  ).toBeTruthy();
  expect((await screen.findByLabelText<HTMLTextAreaElement>('Tailored resume')).value).toBe(
    '# Partial resume',
  );
  expect(screen.getByRole('button', { name: 'Write again' })).toBeTruthy();
  release();
});

test('a cut-off answer is shown as incomplete with a retry, and cannot be saved', async () => {
  serve({});
  renderScreen((_prompt, { onText }) => {
    onText('# Partial resume');
    return Promise.reject(new DraftError('The answer was cut off. Try again.'));
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Write tailored resume' }));
  expect(await screen.findByText('The answer was cut off. Try again.')).toBeTruthy();
  const partial = screen.getByRole('article', { name: 'AI resume' });
  expect(partial.textContent).toContain('The resume below is incomplete.');
  expect(partial.textContent).toContain('Partial resume');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save as new version' })).toBeNull();
});

test('a failed answer offers a retry, and the saved versions list newest first with edit and delete', async () => {
  const version = (id: number, body: string): ResumeVariant => ({
    id,
    body,
    coverage: [],
    createdAt: `2026-12-0${String(id)}T00:00:00Z`,
    updatedAt: 'x',
  });
  const writes = serve({ versions: [version(3, '# Newest'), version(2, '# Older')] });
  const failing: DraftStream = () => Promise.reject(new Error('boom'));
  renderScreen(failing);
  const user = userEvent.setup();
  const list = await screen.findByRole('list', { name: 'Versions' });
  const rows = within(list).getAllByRole('listitem');
  expect(rows[0]?.textContent).toContain('Version 2 (newest)');
  expect(rows[1]?.textContent).toContain('Version 1');

  await user.click(screen.getByRole('button', { name: 'Write tailored resume' }));
  expect(await screen.findByText('Could not write the resume. Try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();

  expect(screen.getByRole('link', { name: 'Review version 1' }).getAttribute('href')).toBe(
    '/applications/7/tailor/review/2',
  );
  await user.click(screen.getByRole('button', { name: 'Edit version 1' }));
  const editor = await screen.findByLabelText<HTMLTextAreaElement>('Saved version');
  expect(editor.value).toBe('# Older');
  await user.type(editor, ' edited');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() =>
    expect(writes.some((w) => w.method === 'PUT' && w.url.endsWith('/2'))).toBe(true),
  );

  await user.click(screen.getByRole('button', { name: 'Delete version 2' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() =>
    expect(writes.some((w) => w.method === 'DELETE' && w.url.endsWith('/3'))).toBe(true),
  );
});

test('without saved requirements or a Home resume the Write button is not offered', async () => {
  serve({ tailoring: null });
  renderScreen(stream('x'));
  expect(await screen.findByText('Save the requirements of this posting first.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Write tailored resume' })).toBeNull();
});

test('an empty Home resume asks for it first', async () => {
  serve({ resume: null });
  renderScreen(stream('x'));
  expect(await screen.findByText('The Home resume is empty. Write it first.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Write tailored resume' })).toBeNull();
});

test('the route opens the screen inside the app', async () => {
  serve({});
  window.history.pushState({}, '', '/applications/7/tailor/resume');
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Write tailored resume' })).toBeTruthy();
});

const oneVersion: ResumeVariant = {
  id: 3,
  body: '# Stored',
  coverage: [],
  createdAt: '2026-12-03T00:00:00Z',
  updatedAt: 'x',
};
const editorValue = (label: string) => screen.getByLabelText<HTMLTextAreaElement>(label).value;

test('Write again, Discard and Edit ask before they replace unsaved text', async () => {
  serve({ versions: [oneVersion] });
  const source = vi.fn(stream('# First'));
  renderScreen(source);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Write tailored resume' }));
  await user.type(await screen.findByLabelText('Tailored resume'), ' mine');
  for (const name of ['Write again', 'Discard', 'Edit version 1']) {
    await user.click(await screen.findByRole('button', { name }));
    expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(editorValue('Tailored resume')).toBe('# First mine');
  }
  expect(source).toHaveBeenCalledTimes(1);
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);

  await user.click(screen.getByRole('button', { name: 'Edit version 1' }));
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard' }),
  );
  await waitFor(() => expect(editorValue('Saved version')).toBe('# Stored'));
  // Opened and not changed: closing it needs no question.
  await user.click(await screen.findByRole('button', { name: 'Discard' }));
  expect(screen.queryByLabelText('Saved version')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a saved version cannot be opened during a run, and a failed run brings the edited text back', async () => {
  serve({ versions: [oneVersion] });
  let fail: (error: Error) => void = () => undefined;
  const source: DraftStream = (_prompt, { onText }) =>
    new Promise<void>((_resolve, reject) => {
      onText('# Half');
      fail = reject;
    });
  renderScreen(source);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Edit version 1' }));
  await user.type(await screen.findByLabelText('Saved version'), ' mine');
  await user.click(screen.getByRole('button', { name: 'Write again' }));
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard' }),
  );
  expect(await screen.findByRole('article', { name: 'AI resume' })).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Edit version 1' })).toBeDisabled();
  fail(new Error('boom'));
  expect(await screen.findByText('Could not write the resume. Try again.')).toBeTruthy();
  expect(editorValue('Saved version')).toBe('# Stored mine');
  expect(screen.getByRole('button', { name: 'Edit version 1' })).toBeEnabled();
});
