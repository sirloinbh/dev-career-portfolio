import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import type { Dashboard } from './dashboard-data';
import { preloadPages } from './pages';
import { parseRequest, unexpectedRequest } from './test/route';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All names here are made up for the test.

const summary: Dashboard = {
  today: '2026-11-16',
  windows: { deadlineDays: 14, interviewDays: 14, expiryDays: 90, postingDays: 2 },
  counts: { educations: 1, careers: 2, projects: 3, skills: 4, certifications: 5, applications: 6 },
  upcomingDeadlines: [
    {
      id: 1,
      companyName: '구름데이터',
      position: '백엔드 개발',
      deadline: '2026-11-16',
      deadlineTime: '18:00',
    },
    { id: 2, companyName: '바다물류', position: null, deadline: '2026-11-20', deadlineTime: null },
  ],
  closingPostings: [
    {
      id: 9,
      companyName: '새벽물류',
      position: '프론트엔드',
      deadline: '2026-11-17',
      deadlineTime: '00:00',
    },
    { id: 10, companyName: '낮회사', position: null, deadline: '2026-11-18', deadlineTime: null },
  ],
  upcomingInterviews: [
    {
      id: 5,
      applicationId: 2,
      companyName: '바다물류',
      position: null,
      round: 2,
      date: '2026-11-18',
      time: '14:30',
    },
  ],
  expiringCertifications: [
    { id: 7, name: '정보처리기사', issuer: '한국산업인력공단', expiryDate: '2026-12-01' },
  ],
  recentlyChanged: [
    { section: 'skills', id: 3, title: 'TypeScript', updatedAt: '2026-11-15T20:00:00.000Z' },
  ],
};

const applications = [
  {
    id: 1,
    companyName: '구름데이터',
    position: null,
    postingUrl: null,
    deadline: '2026-11-18',
    status: 'drafting',
    memo: null,
  },
  {
    id: 2,
    companyName: '바다물류',
    position: null,
    postingUrl: null,
    deadline: null,
    status: 'first_interview',
    memo: null,
  },
  {
    id: 3,
    companyName: '산업체',
    position: null,
    postingUrl: null,
    deadline: null,
    status: 'rejected',
    memo: null,
  },
];
const skills = ['TypeScript', 'SQL', 'Docker'].map((name, i) => ({
  id: i + 1,
  name,
  category: i === 0 ? 'language' : 'tool',
  proficiency: 5 - i,
  memo: null,
  projects: [],
  usedMonths: 12 * (3 - i),
}));

function serve(body: Dashboard | 'offline') {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      if (request.method === 'GET' && request.path === '/api/health') {
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-11-16' })));
      }
      if (request.method === 'GET' && request.path === '/api/applications') {
        return Promise.resolve(new Response(JSON.stringify({ applications })));
      }
      if (request.method === 'GET' && request.path === '/api/skills') {
        return Promise.resolve(new Response(JSON.stringify({ skills })));
      }
      if (request.method === 'GET' && request.path === '/api/careers') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              careers: [],
              today: '2026-11-16',
              experience: { workMonths: 40, internMonths: 6 },
            }),
          ),
        );
      }
      if (request.method !== 'GET' || request.path !== '/api/dashboard')
        return unexpectedRequest(request);
      if (body === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(new Response(JSON.stringify(body)));
    }),
  );
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
}

test('the dashboard shows counts, deadlines, expiries and recent changes with links', async () => {
  serve(summary);
  const counts = await screen.findByRole('list', { name: 'Items per section' });
  expect(within(counts).getByRole('link', { name: /Cover letters\s*6 items/ })).toHaveAttribute(
    'href',
    '/applications',
  );
  expect(within(counts).getByRole('link', { name: /Education\s*1 item$/ })).toHaveAttribute(
    'href',
    '/educations',
  );

  const deadlines = screen.getByRole('region', { name: 'Upcoming deadlines' });
  expect(within(deadlines).getByText(/구름데이터 · 백엔드 개발/)).toBeInTheDocument();
  expect(within(deadlines).getByText('Nov 16, 2026 · Today · 18:00')).toBeInTheDocument();
  expect(within(deadlines).getByText('Nov 20, 2026 · D-4')).toBeInTheDocument();

  const interviews = screen.getByRole('region', { name: 'Upcoming interviews' });
  expect(within(interviews).getByText('바다물류 · Round 2')).toBeInTheDocument();
  expect(within(interviews).getByText('Nov 18, 2026 · D-2 · 14:30')).toBeInTheDocument();
  expect(within(interviews).getByRole('link')).toHaveAttribute('href', '/applications/2');

  const expiring = screen.getByRole('region', { name: 'Expiring certifications' });
  expect(within(expiring).getByText('Expires Dec 1, 2026 · D-15')).toBeInTheDocument();
  const recent = screen.getByRole('region', { name: 'Recently changed' });
  // 20:00 UTC on the 15th is already the 16th in Seoul.
  expect(within(recent).getByText('Skills · Nov 16, 2026')).toBeInTheDocument();
  expect(within(recent).getByRole('link', { name: /TypeScript/ })).toHaveAttribute(
    'href',
    '/skills',
  );

  expect(screen.queryByText('No features yet')).not.toBeInTheDocument();
});

test('a card with nothing to show says so', async () => {
  serve({
    ...summary,
    counts: {
      educations: 0,
      careers: 0,
      projects: 0,
      skills: 0,
      certifications: 0,
      applications: 0,
    },
    upcomingDeadlines: [],
    closingPostings: [],
    upcomingInterviews: [],
    expiringCertifications: [],
    recentlyChanged: [],
  });
  expect(await screen.findByText('No deadlines in the next 14 days')).toBeInTheDocument();
  expect(screen.getByText('No postings close in the next 2 days')).toBeInTheDocument();
  expect(screen.getByText('No interviews in the next 14 days')).toBeInTheDocument();
  expect(screen.getByText('No certifications expire in the next 90 days')).toBeInTheDocument();
  expect(screen.getByText('Nothing has been added yet')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Nothing here yet' })).toBeInTheDocument();
});

test('a failed load is announced', async () => {
  serve('offline');
  expect(
    await screen.findByText(/reach|fetch/i, { selector: '[role="alert"]' }),
  ).toBeInTheDocument();
});

test('KPI cards, the status donut and the skill charts summarize the other lists', async () => {
  serve(summary);
  const kpis = await screen.findByRole('group', { name: 'Key numbers' });
  const active = await within(kpis).findByRole('link', { name: /Active applications\s*2\s*open/ });
  expect(active).toHaveAttribute('href', '/applications');
  expect(within(kpis).getByRole('link', { name: /Deadlines\s*1\s*in 7 days/ })).toHaveAttribute(
    'href',
    '/applications',
  );
  expect(
    await within(kpis).findByRole('link', { name: /Work experience\s*3 years 4 months/ }),
  ).toHaveAttribute('href', '/careers');

  const donut = await screen.findByRole('figure', { name: 'Applications per status' });
  expect(within(donut).getByRole('row', { name: /Drafting\s*1/ })).toBeInTheDocument();
  expect(within(donut).getByRole('row', { name: /Rejected\s*1/ })).toBeInTheDocument();

  expect(
    await screen.findByRole('figure', { name: 'Average proficiency by category (1 to 5)' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Top skills' }));
  const radar = screen.getByRole('figure', { name: 'Proficiency of the top skills' });
  expect(within(radar).getByRole('row', { name: /TypeScript\s*5/ })).toBeInTheDocument();
});

test('postings closing soon are listed with the closing day counted, and link to the postings', async () => {
  serve(summary);
  await screen.findByRole('heading', { name: 'Postings closing soon' });
  // A 00:00 deadline on 11-17 closes at the end of 11-16, so it is "Today" on 11-16.
  const midnight = await screen.findByRole('link', { name: /새벽물류/ });
  expect(midnight).toHaveTextContent('Nov 17, 2026 · Today · 00:00');
  expect(midnight).toHaveAttribute('href', '/postings');
  expect(screen.getByRole('link', { name: /낮회사/ })).toHaveTextContent('Nov 18, 2026 · D-2');
});
