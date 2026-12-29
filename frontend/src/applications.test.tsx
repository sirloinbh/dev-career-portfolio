import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { type Application, deadlineText } from './application-data';
import { preloadPages } from './pages';
import { daysUntil } from './service-date';
import { findLive, getLive } from './test/live';
import { parseRequest, unexpectedRequest } from './test/route';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All companies here are made up for the test.

const application = (
  id: number,
  companyName: string,
  status: Application['status'],
  deadline: string | null,
): Application => ({
  id,
  companyName,
  position: null,
  postingUrl: null,
  deadline,
  status,
  memo: null,
});

const near: Application = {
  ...application(1, '구름데이터', 'drafting', '2026-11-08'),
  position: '백엔드 개발',
  postingUrl: 'https://careers.example.com/jobs/12',
  memo: '포트폴리오 링크 첨부',
};
const today = application(2, '한빛소프트', 'drafting', '2026-11-05');
const open = application(3, '새벽커머스', 'drafting', null);
const sent = application(4, '바다물류', 'submitted', '2026-11-01');
const done = application(5, '숲게임즈', 'rejected', '2025-01-10');

/** Answers /api/applications with `result` (or an error) and /api/health with a date. */
function serve(result: { status: number; body: object } | 'offline') {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      if (request.method === 'GET' && request.path === '/api/health') {
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-11-05' })));
      }
      if (request.method !== 'GET' || request.path !== '/api/applications') {
        return unexpectedRequest(request);
      }
      if (result === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(new Response(JSON.stringify(result.body), { status: result.status }));
    }),
  );
}

/** 2026-11-05 00:30 in Seoul, which is still 2026-11-04 in UTC (the tests run with TZ=UTC). */
function setSeoulJustAfterMidnight() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-04T15:30:00Z'));
}

function openApplications() {
  window.history.replaceState(null, '', '/applications');
  render(<App />);
}

const item = (name: string) => screen.getByRole('listitem', { name });

test('the Cover letters menu leads to the application list', async () => {
  serve({ status: 200, body: { applications: [] } });
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Cover letters' }));
  expect(window.location.pathname).toBe('/applications');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Cover letters' }),
  ).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Cover letters' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('applications keep the API order and show status, position, deadline and memo', async () => {
  setSeoulJustAfterMidnight();
  serve({ status: 200, body: { applications: [near, today, open, sent, done] } });
  openApplications();
  await screen.findByRole('group', { name: 'Application list' });
  expect(getLive('status')).toHaveTextContent('5 entries');
  expect(screen.getByRole('region', { name: 'Cover letters' })).toHaveAttribute(
    'aria-busy',
    'false',
  );
  expect(
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(['구름데이터', '한빛소프트', '새벽커머스', '바다물류', '숲게임즈']);

  const first = item('구름데이터');
  expect(within(first).getByText('Drafting')).toBeInTheDocument();
  expect(within(first).getByText('백엔드 개발')).toBeInTheDocument();
  // 2026-11-08 is three days after "today" in Seoul (UTC is still 11-04, which would say four).
  expect(within(first).getByText('Due Nov 8, 2026 · D-3')).toBeInTheDocument();
  expect(within(first).getByRole('term')).toHaveTextContent('Notes');
  expect(within(first).getByRole('definition')).toHaveTextContent('포트폴리오 링크 첨부');

  expect(within(item('한빛소프트')).getByText('Due Nov 5, 2026 · Due today')).toBeInTheDocument();
  expect(within(item('새벽커머스')).getByText('No deadline')).toBeInTheDocument();
  // Submitted and rejected applications show the date alone, without a countdown.
  expect(within(item('바다물류')).getByText('Submitted')).toBeInTheDocument();
  expect(within(item('바다물류')).getByText('Due Nov 1, 2026')).toBeInTheDocument();
  expect(within(item('숲게임즈')).getByText('Rejected')).toBeInTheDocument();
  expect(within(item('숲게임즈')).getByText('Due Jan 10, 2025')).toBeInTheDocument();
});

test('the posting link opens in a new tab and names its company', async () => {
  serve({ status: 200, body: { applications: [near, open] } });
  openApplications();
  const link = await screen.findByRole('link', {
    name: /^Job posting\s+of\s+구름데이터\s+\(opens in a new tab\)$/,
  });
  expect(link).toHaveAttribute('href', 'https://careers.example.com/jobs/12');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  // No link, position or memo stored: only the name, the status and the deadline line are shown,
  // with no empty line left for the missing parts. The Edit link (#49) is the row's only link.
  const bare = item('새벽커머스');
  expect(within(bare).queryByRole('link', { name: /Job posting/ })).not.toBeInTheDocument();
  expect(within(bare).queryByRole('term')).not.toBeInTheDocument();
  expect([...bare.querySelectorAll('p')].map((line) => line.textContent)).toEqual(['No deadline']);
});

test('a posting link that is not a web address is never put in an href', async () => {
  serve({
    status: 200,
    body: { applications: [{ ...near, postingUrl: 'javascript:alert(1)' }] },
  });
  openApplications();
  await screen.findByRole('group', { name: 'Application list' });
  expect(
    within(item('구름데이터')).queryByRole('link', { name: /Job posting/ }),
  ).not.toBeInTheDocument();
  expect(item('구름데이터').querySelector('a[href^="javascript:"]')).toBeNull();
});

test('an empty list explains what will appear', async () => {
  serve({ status: 200, body: { applications: [] } });
  openApplications();
  expect(await screen.findByText('No applications added yet')).toBeInTheDocument();
  expect(getLive('status')).toHaveTextContent('0 entries');
  expect(screen.queryByRole('group', { name: 'Application list' })).not.toBeInTheDocument();
});

test('a failed request shows an English error with the reason', async () => {
  serve({ status: 500, body: { error: 'Server error' } });
  openApplications();
  expect(await findLive('alert')).toHaveTextContent('Could not load applications. Server error');
  expect(screen.queryByText('No applications added yet')).not.toBeInTheDocument();
});

test('an unreachable server is reported, not shown as an empty list', async () => {
  serve('offline');
  openApplications();
  expect(await findLive('alert')).toHaveTextContent('Could not load applications.');
  expect(screen.queryByText('No applications added yet')).not.toBeInTheDocument();
});

test('the loading state is announced and marks the page busy', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => {})),
  );
  openApplications();
  expect(getLive('status')).toHaveTextContent('Loading applications');
  expect(screen.getByRole('region', { name: 'Cover letters' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
});

test('a draft deadline follows the exact time: 00:00, a time already reached, and rolling (#522)', () => {
  const draft = (deadline: string | null, deadlineTime: string | null = null) => ({
    deadline,
    deadlineTime,
    status: 'drafting' as const,
  });
  // 12/31 00:00 closes at the end of 12/30.
  const midnight = draft('2026-12-31', '00:00');
  expect(deadlineText(midnight, '2026-12-29', '10:00')).toBe('Due Dec 31, 2026 · 00:00 · D-1');
  expect(deadlineText(midnight, '2026-12-30', '23:59')).toBe(
    'Due Dec 31, 2026 · 00:00 · Due today',
  );
  expect(deadlineText(midnight, '2026-12-31', '00:00')).toBe('Due Dec 31, 2026 · 00:00 · Overdue');
  const evening = draft('2026-12-30', '18:00');
  expect(deadlineText(evening, '2026-12-30', '17:59')).toBe('Due Dec 30, 2026 · 18:00 · Due today');
  expect(deadlineText(evening, '2026-12-30', '18:00')).toBe('Due Dec 30, 2026 · 18:00 · Overdue');
  expect(deadlineText({ ...draft(null), deadlineKind: 'rolling' }, '2026-12-30')).toBe('Rolling');
  expect(deadlineText({ ...evening, status: 'submitted' }, '2026-12-31')).toBe(
    'Due Dec 30, 2026 · 18:00',
  );
});

test('display rules: deadline countdown and day counts', () => {
  const drafting = (deadline: string | null) => ({ deadline, status: 'drafting' as const });
  expect(deadlineText(drafting(null), '2026-11-05')).toBe('No deadline');
  expect(deadlineText(drafting('2026-11-06'), '2026-11-05')).toBe('Due Nov 6, 2026 · D-1');
  expect(deadlineText(drafting('2026-11-05'), '2026-11-05')).toBe('Due Nov 5, 2026 · Due today');
  expect(deadlineText(drafting('2026-11-04'), '2026-11-05')).toBe('Due Nov 4, 2026 · Overdue');
  expect(deadlineText({ deadline: '2026-11-04', status: 'rejected' }, '2026-11-05')).toBe(
    'Due Nov 4, 2026',
  );
  // Across a month end, a year end and a leap day.
  expect(daysUntil('2026-12-01', '2026-11-30')).toBe(1);
  expect(daysUntil('2027-01-01', '2026-12-31')).toBe(1);
  expect(daysUntil('2028-03-01', '2028-02-28')).toBe(2);
  expect(daysUntil('2026-11-01', '2026-11-05')).toBe(-4);
});

test('the list is searched by company or position and filtered by stage, then cleared', async () => {
  serve({ status: 200, body: { applications: [near, today, open, sent, done] } });
  openApplications();
  await screen.findByRole('group', { name: 'Application list' });
  const names = () =>
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

  // The position is searched too.
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: '백엔드' } });
  expect(names()).toEqual(['구름데이터']);
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: '물류' } });
  expect(names()).toEqual(['바다물류']);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

  // The stage filter offers every stage; the rows keep the API order.
  const stage = screen.getByLabelText('Stage');
  expect(within(stage).getAllByRole('option')).toHaveLength(10);
  fireEvent.change(stage, { target: { value: 'drafting' } });
  expect(names()).toEqual(['구름데이터', '한빛소프트', '새벽커머스']);
  fireEvent.change(stage, { target: { value: 'rejected' } });
  expect(names()).toEqual(['숲게임즈']);

  // Search and stage together, with nothing left.
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: '구름' } });
  expect(screen.getByText('No entries match')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(names()).toEqual(['구름데이터', '한빛소프트', '새벽커머스', '바다물류', '숲게임즈']);
});

test('the sort choice orders by deadline with no deadline last, or by company, within each stage group', async () => {
  serve({ status: 200, body: { applications: [near, today, open, sent, done] } });
  openApplications();
  await screen.findByRole('group', { name: 'Application list' });
  const names = () =>
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'deadline' } });
  expect(names()).toEqual(['한빛소프트', '구름데이터', '새벽커머스', '바다물류', '숲게임즈']);
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'company' } });
  expect(names()).toEqual(['구름데이터', '새벽커머스', '한빛소프트', '바다물류', '숲게임즈']);
});

test("the phone list groups by the board's columns with the same counts, and a chip shows one group", async () => {
  serve({ status: 200, body: { applications: [near, today, open, sent, done] } });
  openApplications();
  await screen.findByRole('group', { name: 'Application list' });
  const headings = () =>
    screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  expect(headings()).toEqual(['Drafting · 3', 'Submitted · 1', 'Closed · 1']);
  const chips = screen.getByRole('radiogroup', { name: 'Show one stage group' });
  expect(within(chips).getByRole('radio', { name: 'Interviewing 0' })).toBeInTheDocument();
  fireEvent.click(within(chips).getByRole('radio', { name: 'Submitted 1' }));
  expect(headings()).toEqual(['Submitted · 1']);
  expect(
    screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
  ).toEqual(['바다물류']);
  // The chosen chip is chosen again to show every group.
  fireEvent.click(within(chips).getByRole('radio', { name: 'Submitted 1' }));
  expect(headings()).toHaveLength(3);
});
