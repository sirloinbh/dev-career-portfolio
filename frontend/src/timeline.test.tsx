import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import { getLive } from './test/live';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All names here are made up for the test.

const career = (id: number, company: string, startDate: string, endDate: string | null) => ({
  id,
  company,
  department: null,
  position: 'Developer',
  employmentType: 'full_time',
  startDate,
  endDate,
  duties: null,
  achievements: null,
});

function serve(
  data: { careers: object[]; educations: object[]; projects: object[] },
  fail = false,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/health') {
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-11-27' })));
      }
      if (fail)
        return Promise.resolve(new Response(JSON.stringify({ error: 'Down' }), { status: 503 }));
      const key = /\/api\/(\w+)/.exec(url)?.[1] as keyof typeof data;
      return Promise.resolve(new Response(JSON.stringify({ [key]: data[key] })));
    }),
  );
}

const project = {
  id: 7,
  name: 'Payments',
  organization: null,
  careerId: 1,
  startDate: '2022-05-01',
  endDate: '2022-09-01',
  role: null,
  summary: null,
  contributions: null,
  skillIds: [],
  repositoryUrl: null,
  serviceUrl: null,
};

const school = {
  id: 3,
  school: 'Test U',
  major: 'Computer science',
  degree: 'bachelor',
  status: 'graduated',
  startDate: '2010-03-01',
  endDate: '2014-02-28',
  gpa: null,
  gpaScale: null,
  memo: null,
};

test('the menu leads to the timeline, which shows every kind newest first with projects under their career', async () => {
  serve({
    careers: [
      career(1, 'Hanbit Soft', '2020-01-01', null),
      career(2, 'Old Co', '2015-01-01', '2016-12-31'),
    ],
    educations: [school],
    projects: [project],
  });
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Timeline' }));
  expect(window.location.pathname).toBe('/timeline');
  expect(await screen.findByRole('heading', { level: 1, name: 'Timeline' })).toBeInTheDocument();
  await screen.findByLabelText('Career: Hanbit Soft');

  const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
  // The project is nested in its career, and the two earlier items follow in time order.
  expect(titles).toEqual(['Hanbit Soft', 'Payments', 'Old Co', 'Test U']);
  // Sticky year headings group the cards.
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    '2020',
    '2015',
    '2010',
  ]);
  const job = screen.getByLabelText('Career: Hanbit Soft');
  expect(within(job).getByText('Ongoing')).toBeInTheDocument();
  expect(within(job).getByRole('list', { name: 'Projects at Hanbit Soft' })).toBeInTheDocument();
  expect(getLive('status')).toHaveTextContent('4 entries');
  // Each entry links to its edit screen.
  expect(screen.getByRole('link', { name: 'Edit Hanbit Soft' })).toHaveAttribute(
    'href',
    '/careers/1/edit',
  );
  expect(screen.getByRole('link', { name: 'Edit Payments' })).toHaveAttribute(
    'href',
    '/projects/7/edit',
  );
  expect(screen.getByRole('link', { name: 'Edit Test U' })).toHaveAttribute(
    'href',
    '/educations/3/edit',
  );
  expect(within(menu).getByRole('link', { name: 'Timeline' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('a project row shows its links, and only the ones it has', async () => {
  serve({
    careers: [career(1, 'Hanbit Soft', '2020-01-01', null)],
    educations: [],
    projects: [
      {
        ...project,
        repositoryUrl: 'https://github.com/acme/pay',
        serviceUrl: 'https://pay.example',
      },
      { ...project, id: 8, name: 'Search', serviceUrl: 'https://search.example' },
      { ...project, id: 9, name: 'Quiet' },
    ],
  });
  window.history.replaceState(null, '', '/timeline');
  render(<App />);
  const both = await screen.findByLabelText('Project: Payments');
  expect(within(both).getByRole('link', { name: /^Repository/ })).toHaveAttribute(
    'href',
    'https://github.com/acme/pay',
  );
  expect(within(both).getByRole('link', { name: /^Website/ })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  const one = screen.getByLabelText('Project: Search');
  expect(within(one).queryByRole('link', { name: /^Repository/ })).toBeNull();
  expect(within(one).getByRole('link', { name: /^Website/ })).toBeInTheDocument();
  expect(
    within(screen.getByLabelText('Project: Quiet')).queryByRole('link', {
      name: /^(Repository|Website)/,
    }),
  ).toBeNull();
});

test('overlapping entries share one group', async () => {
  serve({
    careers: [career(1, 'Job A', '2018-01-01', '2021-12-31')],
    educations: [{ ...school, startDate: '2020-03-01', endDate: '2022-02-28' }],
    projects: [],
  });
  window.history.replaceState(null, '', '/timeline');
  render(<App />);
  const group = await screen.findByRole('list', { name: 'Overlapping entries' });
  expect(
    within(group)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(['Test U', 'Job A']);
});

test('an empty timeline explains what will appear', async () => {
  serve({ careers: [], educations: [], projects: [] });
  window.history.replaceState(null, '', '/timeline');
  render(<App />);
  expect(await screen.findByText('Nothing on the timeline yet')).toBeInTheDocument();
});

test('a load error is shown with a retry', async () => {
  serve({ careers: [], educations: [], projects: [] }, true);
  window.history.replaceState(null, '', '/timeline');
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

test('overlapping entries are overlapping bars on a zoomable year axis, linked to their edit pages', async () => {
  serve({
    careers: [career(1, 'Hanbit Soft', '2020-01-01', null)],
    educations: [{ ...school, startDate: '2019-03-01', endDate: '2021-02-28' }],
    projects: [project],
  });
  window.history.replaceState(null, '', '/timeline');
  const { container } = render(<App />);
  await screen.findByLabelText('Career: Hanbit Soft');
  const chart = container.querySelector('[data-slot="gantt-chart"]') as HTMLElement;
  const bar = (name: string) =>
    within(chart)
      .getByText(new RegExp(`^${name} ·`))
      .closest('a') as HTMLElement;
  expect(bar('Hanbit Soft')).toHaveAttribute('href', '/careers/1/edit');
  expect(bar('Payments')).toHaveAttribute('href', '/projects/7/edit');
  // The degree (2019-2021) and the job (2020 on) overlap on the axis.
  const left = (el: HTMLElement) => parseFloat(el.style.left);
  const right = (el: HTMLElement) => left(el) + parseFloat(el.style.width);
  expect(left(bar('Hanbit Soft'))).toBeLessThan(right(bar('Test U')));
  expect(left(bar('Test U'))).toBeLessThan(left(bar('Hanbit Soft')));

  const width = () => (chart.firstElementChild as HTMLElement).style.width;
  const before = width();
  fireEvent.change(screen.getByRole('slider', { name: 'Zoom the time axis' }), {
    target: { value: '200' },
  });
  expect(width()).not.toBe(before);
  // The drawing is a second view; the cards stay the accessible one.
  expect(chart).toHaveAttribute('aria-hidden', 'true');
});
