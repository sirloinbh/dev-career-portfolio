import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';

import { App } from './app';
import type { Application } from './application-data';
import { closingDays, closingState, deadlineDayText } from './deadline';
import { preloadPages } from './pages';
import { byDeadline, inTab, salaryText, tabOf } from './posting-data';
import { applyFilters, emptyFilters, filtersFromParams, filtersToParams } from './posting-filters';
import { must } from './test/must';
import { parseRequest, unexpectedRequest } from './test/route';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Today is 2026-12-16, 10:00 in Seoul, whatever the real date is. Only Date is faked so promises and timers still run.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T01:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// All companies here are made up for the test.
const posting = (
  id: number,
  companyName: string,
  extra: Partial<Application> = {},
): Application => ({
  id,
  companyName,
  position: '프론트엔드',
  postingUrl: null,
  deadline: null,
  status: 'considering',
  memo: null,
  ...extra,
});

const rows: Application[] = [
  posting(1, '큰회사', { companySize: 'large', deadlineKind: 'rolling', fit: 'medium' }),
  posting(2, '가운데회사', {
    companySize: 'mid_sized',
    deadline: '2026-12-20',
    deadlineTime: '18:30',
    fit: 'high',
    experience: '3-7 years',
    technologies: ['React', 'TypeScript'],
    location: 'Seoul',
    salaryMin: 5000,
    salaryMax: 7000,
    postingUrl: 'https://jobs.example.com/2',
  }),
  posting(3, '작은회사', {
    companySize: 'small',
    deadline: '2026-12-18',
    fit: 'unverified',
  }),
  posting(4, '관심회사', {
    companySize: 'large',
    watch: 'interest',
    deadlineKind: 'check_posting',
  }),
  posting(5, '지원회사', { status: 'drafting', deadline: '2026-12-19' }),
];

function serve(initial: Application[], wide: boolean) {
  const store = [...initial];
  const calls: { method: string; path: string; body: Record<string, unknown> | undefined }[] = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query.includes('min-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      const json = (data: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (request.method === 'GET' && request.path === '/api/health') {
        return json({ today: '2026-12-16' });
      }
      if (request.method === 'GET' && request.path === '/api/applications') {
        return json({ applications: store });
      }
      if (request.method === 'GET' && request.path === `/api/applications/${String(request.id)}`) {
        return json({ application: store.find((item) => item.id === request.id) });
      }
      calls.push({ method: request.method, path: request.path, body });
      if (request.method === 'POST' && request.path === '/api/applications') {
        const created = { ...(body as unknown as Application), id: 99 };
        store.push(created);
        return json({ application: created }, 201);
      }
      if (request.method === 'PUT' && request.id !== null) {
        const at = store.findIndex((item) => item.id === request.id);
        store[at] = { ...must(store[at]), ...(body as unknown as Application) };
        return json({ application: store[at] });
      }
      if (request.method === 'DELETE' && request.id !== null) {
        store.splice(
          store.findIndex((item) => item.id === request.id),
          1,
        );
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (request.method === 'GET' && request.path.endsWith('/delete-summary')) {
        return json({
          summary: {
            questions: 0,
            interviews: 0,
            requirements: false,
            resumeVersions: 0,
            highlightedProjects: 0,
          },
        });
      }
      return unexpectedRequest(request);
    }),
  );
  return calls;
}

const open = (path = '/postings') => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

test('only Considering applications are listed, soonest dated deadline first, then rolling, then check posting', async () => {
  serve(rows, false);
  open();
  const list = await screen.findByRole('list', { name: 'Job postings' });
  expect(
    within(list)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(['작은회사', '가운데회사', '큰회사', '관심회사']);
});

test('a phone card shows fit, deadline with time, experience, technologies, location, salary and the link', async () => {
  serve(rows, false);
  open();
  const card = await screen.findByRole('listitem', { name: '가운데회사' });
  expect(card).toHaveTextContent('High');
  expect(card).toHaveTextContent('Dec 20, 2026 · 18:30');
  expect(card).toHaveTextContent('3-7 years');
  expect(within(card).getByRole('list', { name: 'Technologies' })).toHaveTextContent('React');
  expect(card).toHaveTextContent('Seoul');
  expect(card).toHaveTextContent('5,000-7,000');
  expect(within(card).getByRole('link', { name: /Job posting/ })).toHaveAttribute(
    'href',
    'https://jobs.example.com/2',
  );
  expect(
    within(screen.getByRole('listitem', { name: '큰회사' })).getByText('Rolling'),
  ).toBeInTheDocument();
  expect(screen.getByText('Check posting')).toBeInTheDocument();
});

test('the sheet tabs count and filter: a watched company is only on the watch tab', async () => {
  serve(rows, false);
  open();
  await screen.findByRole('list', { name: 'Job postings' });
  const tabs = screen.getByRole('radiogroup', { name: 'Show one sheet' });
  const labels = within(tabs)
    .getAllByRole('radio')
    .map((radio) => radio.textContent);
  expect(labels).toEqual(['All 4', 'Watch 1', 'Large 1', 'Mid-sized 1', 'Small and startup 1']);
  await userEvent.click(within(tabs).getByRole('radio', { name: 'Watch 1' }));
  const list = await screen.findByRole('list', { name: 'Job postings' });
  expect(
    within(list)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['관심회사']);
  expect(window.location.search).toBe('?tab=watch');
  await userEvent.click(within(tabs).getByRole('radio', { name: 'Large 1' }));
  expect(
    within(await screen.findByRole('list', { name: 'Job postings' }))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['큰회사']);
});

test('a wide screen shows a table with the company and position columns and the same facts', async () => {
  serve(rows, true);
  open();
  const table = await screen.findByRole('table');
  const headers = within(table)
    .getAllByRole('columnheader')
    .map((header) => header.textContent);
  expect(headers.slice(0, 4)).toEqual(['Company', 'Position', 'Fit', 'Deadline']);
  const row = within(table).getByRole('cell', { name: '가운데회사' }).closest('tr');
  expect(row).not.toBeNull();
  expect(must(row)).toHaveTextContent('Dec 20, 2026 · 18:30');
  expect(must(row)).toHaveTextContent('5,000-7,000');
});

test('the postings screen links to the spreadsheet import and the search notes', async () => {
  serve(rows, false);
  open();
  await screen.findByRole('heading', { level: 1, name: 'Postings' });
  expect(screen.getByRole('link', { name: 'Import spreadsheet' })).toHaveAttribute(
    'href',
    '/job-posting-import',
  );
  expect(screen.getByRole('link', { name: 'Search notes' })).toHaveAttribute(
    'href',
    '/search-notes',
  );
});

test('Add posting saves a Considering application and returns to the postings', async () => {
  const calls = serve([], false);
  open();
  await screen.findByRole('heading', { level: 1, name: 'Postings' });
  fireEvent.click(screen.getByRole('link', { name: 'Add posting' }));
  expect(window.location.pathname).toBe('/postings/new');
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Company name'), '새회사');
  await user.type(screen.getByLabelText('Position'), '풀스택');
  await user.selectOptions(screen.getByLabelText('Fit'), 'High');
  await user.selectOptions(screen.getByLabelText('Deadline kind'), 'Rolling');
  expect(screen.queryByLabelText('Deadline')).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('Minimum years'), '3');
  await user.type(screen.getByLabelText('Technologies'), 'React,Go,');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  await screen.findByRole('heading', { level: 1, name: 'Postings' });
  expect(window.location.pathname).toBe('/postings');
  const post = must(calls.find((call) => call.method === 'POST'));
  expect(post.body).toMatchObject({
    companyName: '새회사',
    status: 'considering',
    fit: 'high',
    deadlineKind: 'rolling',
    deadline: null,
    deadlineTime: null,
    minYears: 3,
    technologies: ['React', 'Go'],
  });
});

test('Edit keeps the posting fields and Delete removes the posting after a confirmation', async () => {
  const calls = serve(rows.slice(0, 2), false);
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('link', { name: 'Edit 가운데회사' }));
  expect(window.location.pathname).toBe('/postings/2/edit');
  const company = await screen.findByLabelText('Company name');
  expect(company).toHaveValue('가운데회사');
  expect(screen.getByLabelText('Fit')).toHaveValue('high');
  expect(screen.getByLabelText('Deadline time')).toHaveValue('18:30');
  await user.selectOptions(screen.getByLabelText('Fit'), 'Medium');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { level: 1, name: 'Postings' });
  expect(must(calls.find((call) => call.method === 'PUT')).body).toMatchObject({
    fit: 'medium',
    deadline: '2026-12-20',
    deadlineTime: '18:30',
    technologies: ['React', 'TypeScript'],
    status: 'considering',
  });

  await user.click(await screen.findByRole('button', { name: 'Delete 큰회사' }));
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true));
  await waitFor(() =>
    expect(screen.queryByRole('listitem', { name: '큰회사' })).not.toBeInTheDocument(),
  );
});

test('Save, Cancel and the back link return to the same tab, filters, search and sort (#525)', async () => {
  serve(rows, false);
  const view = '?tab=watch&q=%EA%B4%80%EC%8B%AC&sort=company';
  open(`/postings${view}`);
  const user = userEvent.setup();
  const edit = async () => {
    await user.click(await screen.findByRole('link', { name: 'Edit 관심회사' }));
    await screen.findByRole('heading', { level: 1, name: 'Edit posting' });
    expect(window.location.search).toBe('');
  };
  const backOnTheView = async () => {
    await screen.findByRole('heading', { level: 1, name: 'Postings' });
    expect(window.location.pathname + window.location.search).toBe(`/postings${view}`);
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('관심');
  };

  await edit();
  await user.click(screen.getByRole('link', { name: 'Cancel' }));
  await backOnTheView();

  await edit();
  // The menu has a link of the same name; this one is the back link of the page.
  const page = screen.getByRole('region', { name: 'Edit posting' });
  await user.click(within(page).getByRole('link', { name: 'Postings' }));
  await backOnTheView();

  await edit();
  await user.type(screen.getByLabelText('Location'), 'Seoul');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await backOnTheView();

  await user.click(screen.getByRole('link', { name: 'Add posting' }));
  await screen.findByRole('heading', { level: 1, name: 'Add posting' });
  await user.click(screen.getByRole('link', { name: 'Cancel' }));
  await backOnTheView();
});

test('a direct visit to an edit page returns to the plain list', async () => {
  serve(rows, false);
  open('/postings/4/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit posting' });
  expect(await screen.findByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/postings');
});

test('deadline text, order, salary text and tabs follow the posting fields', () => {
  expect(deadlineDayText(posting(1, 'a', { deadline: '2026-12-20' }))).toBe('Dec 20, 2026');
  expect(deadlineDayText(posting(1, 'a'))).toBe('No deadline');
  expect(deadlineDayText(posting(1, 'a', { deadlineKind: 'rolling' }))).toBe('Rolling');
  const sorted = [
    posting(1, 'check', { deadlineKind: 'check_posting' }),
    posting(2, 'later', { deadline: '2026-12-20', deadlineTime: '09:00' }),
    posting(3, 'rolling', { deadlineKind: 'rolling' }),
    posting(4, 'sooner', { deadline: '2026-12-20', deadlineTime: '08:00' }),
  ].sort(byDeadline);
  expect(sorted.map((row) => row.companyName)).toEqual(['sooner', 'later', 'rolling', 'check']);
  expect(salaryText(posting(1, 'a', { salary: 'Negotiable', salaryMin: 1 }))).toBe('Negotiable');
  expect(salaryText(posting(1, 'a', { salaryMin: 5000 }))).toBe('5,000+');
  expect(salaryText(posting(1, 'a'))).toBeNull();
  expect(tabOf(posting(1, 'a'))).toBe('small');
  expect(inTab(posting(1, 'a', { watch: 'similar', companySize: 'large' }), 'large')).toBe(false);
});

test('closing state: the exact time decides, a 00:00 deadline closes the day before, rolling never closes (#443)', () => {
  const today = '2026-12-16';
  const state = (extra: Partial<Application>) =>
    closingState(posting(1, 'a', extra), today, '10:00');
  // The boundaries of the window: today, the day after tomorrow, three days out, yesterday.
  expect(state({ deadline: '2026-12-16' })).toBe('soon');
  expect(state({ deadline: '2026-12-18' })).toBe('soon');
  expect(state({ deadline: '2026-12-19' })).toBe('open');
  expect(state({ deadline: '2026-12-15' })).toBe('closed');
  // Today: a time already reached is closed, a later one is open, no time is open all day.
  expect(state({ deadline: '2026-12-16', deadlineTime: '09:59' })).toBe('closed');
  expect(state({ deadline: '2026-12-16', deadlineTime: '10:00' })).toBe('closed');
  expect(state({ deadline: '2026-12-16', deadlineTime: '10:01' })).toBe('soon');
  // 00:00 closes at the end of the day before: tomorrow 00:00 is closing today, today 00:00 is closed.
  expect(state({ deadline: '2026-12-17', deadlineTime: '00:00' })).toBe('soon');
  expect(state({ deadline: '2026-12-16', deadlineTime: '00:00' })).toBe('closed');
  expect(state({ deadline: '2026-12-19', deadlineTime: '00:00' })).toBe('soon');
  expect(state({ deadline: '2026-12-20', deadlineTime: '00:00' })).toBe('open');
  expect(
    closingDays(posting(1, 'a', { deadline: '2026-12-31', deadlineTime: '00:00' }), '2026-12-30'),
  ).toBe(0);
  // Rolling, check posting and no deadline are never marked.
  expect(state({ deadlineKind: 'rolling' })).toBe('none');
  expect(state({ deadlineKind: 'check_posting' })).toBe('none');
  expect(state({})).toBe('none');
});

test('closing soon rows are marked, closed ones are marked and go last (#443)', async () => {
  serve(
    [
      posting(1, '지난회사', { deadline: '2026-12-15' }),
      posting(2, '곧회사', { deadline: '2026-12-17' }),
      posting(3, '먼회사', { deadline: '2026-12-30' }),
      posting(4, '상시회사', { deadlineKind: 'rolling' }),
    ],
    false,
  );
  open();
  const list = await screen.findByRole('list', { name: 'Job postings' });
  expect(
    within(list)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(['곧회사', '먼회사', '상시회사', '지난회사']);
  expect(
    within(screen.getByRole('listitem', { name: '곧회사' })).getByText('Closing soon'),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole('listitem', { name: '지난회사' })).getByText('Closed'),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole('listitem', { name: '먼회사' })).queryByText('Closing soon'),
  ).toBeNull();
  expect(
    within(screen.getByRole('listitem', { name: '상시회사' })).queryByText('Closing soon'),
  ).toBeNull();
});

// Made-up postings for the filters.
const pool: Application[] = [
  posting(1, 'A', {
    fit: 'high',
    watch: 'interest',
    companySize: 'large',
    source: 'wanted',
    testStatus: 'none',
    technologies: ['Vue', 'TypeScript'],
    location: '서울 강남',
    minYears: 2,
    maxYears: 4,
    salaryMax: 7000,
  }),
  posting(2, 'B', {
    fit: 'medium',
    companySize: 'small',
    source: 'jobkorea',
    testStatus: 'has_test',
    technologies: ['React'],
    location: '경기 성남시 판교',
    minYears: 5,
    salaryMin: 4000,
    salaryMax: 4500,
  }),
  posting(3, 'C', { deadline: '2026-12-10' }),
  posting(4, 'D', { location: 'Busan', minYears: 0, maxYears: 1, technologies: ['vue'] }),
];
const names = (filters: Partial<typeof emptyFilters>) =>
  applyFilters(pool, { ...emptyFilters, ...filters }, '2026-12-16', '10:00').map(
    (row) => row.companyName,
  );

test('each posting filter narrows the list as the notes sheet does (#444)', () => {
  expect(names({})).toEqual(['A', 'B', 'C', 'D']);
  expect(names({ fit: 'high' })).toEqual(['A']);
  expect(names({ watch: 'interest' })).toEqual(['A']);
  expect(names({ size: 'small' })).toEqual(['B']);
  // Rows without a size count as unknown.
  expect(names({ size: 'unknown' })).toEqual(['C', 'D']);
  expect(names({ source: 'jobkorea' })).toEqual(['B']);
  expect(names({ test: 'none' })).toEqual(['A']);
  expect(names({ test: 'unknown' })).toEqual(['C', 'D']);
  // A technology matches whatever its case.
  expect(names({ tech: 'Vue' })).toEqual(['A', 'D']);
  expect(names({ region: 'seoul' })).toEqual(['A']);
  expect(names({ region: 'gyeonggi' })).toEqual(['B']);
  // Experience: the years must be inside the posting's range; a posting that gives none is kept.
  expect(names({ years: '3' })).toEqual(['A', 'C']);
  expect(names({ years: '5' })).toEqual(['B', 'C']);
  // Salary: the top end must reach the figure; a posting without a figure is kept.
  expect(names({ salary: '5000' })).toEqual(['A', 'C', 'D']);
  // Only a minimum (5,000 or more) is not known to fall short either (#524).
  const open = posting(5, 'E', { salaryMin: 5000, salaryMax: null });
  expect(applyFilters([open], { ...emptyFilters, salary: '6000' })).toEqual([open]);
  // Closed postings (C closed on 12-10) can be hidden.
  expect(names({ hideClosed: true })).toEqual(['A', 'B', 'D']);
});

test('filters combine, and make a URL that reads back the same (#444)', () => {
  expect(names({ tech: 'vue', region: 'seoul', years: '3', salary: '5000' })).toEqual(['A']);
  expect(names({ tech: 'vue', region: 'gyeonggi' })).toEqual([]);
  const filters = {
    ...emptyFilters,
    fit: 'high',
    tech: 'Vue',
    years: '3',
    salary: '5000',
    hideClosed: true,
  };
  const url = filtersToParams(filters, new URLSearchParams('tab=large&q=x'));
  expect(url.get('tab')).toBe('large');
  expect(url.get('q')).toBe('x');
  expect(filtersFromParams(url)).toEqual(filters);
  // Empty values leave no parameter, and an unknown value is ignored.
  expect(filtersToParams(emptyFilters, url).toString()).toBe('tab=large&q=x');
  expect(filtersFromParams(new URLSearchParams('fit=great&years=abc&region=mars')).fit).toBe('');
});

test('the filters on the screen narrow the rows and live in the URL (#444)', async () => {
  serve(pool, false);
  open('/postings?tech=Vue');
  const list = await screen.findByRole('list', { name: 'Job postings' });
  expect(
    within(list)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['A', 'D']);
  expect(screen.getByLabelText('Technology')).toHaveValue('Vue');
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText('Region'), 'Seoul');
  expect(window.location.search).toContain('region=seoul');
  expect(window.location.search).toContain('tech=Vue');
  expect(
    within(await screen.findByRole('list', { name: 'Job postings' }))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['A']);
  // The tab counts follow the filters.
  expect(screen.getByRole('radio', { name: 'All 1' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(window.location.search).toBe('');
  await user.type(screen.getByLabelText('Accepts years of experience'), '5');
  expect(window.location.search).toBe('?years=5');
  await user.click(screen.getByRole('checkbox', { name: 'Hide closed' }));
  expect(window.location.search).toContain('hideClosed=1');
});
