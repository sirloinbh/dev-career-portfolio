import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { GanttChart } from './gantt-chart';
import type { GanttRow } from './gantt-data';

const rows: GanttRow[] = [
  {
    key: 'career-1',
    label: 'Acme',
    start: '2020-03-01',
    end: '2026-11-27',
    ongoing: true,
    to: '/careers/1/edit',
    periodText: 'Mar 2020 – Present',
    tone: 'primary',
  },
  {
    key: 'project-2',
    label: 'Payments',
    start: '2021-01-01',
    end: '2021-06-30',
    ongoing: false,
    to: '/projects/2/edit',
    periodText: 'Jan 2021 – Jun 2021',
    tone: 'muted',
  },
];

test('each bar links to its edit page with its period as text, on a year axis', () => {
  render(
    <MemoryRouter>
      <GanttChart rows={rows} pxPerYear={80} />
    </MemoryRouter>,
  );
  const link = screen.getByText('Acme · Mar 2020 – Present', { exact: false }).closest('a');
  expect(link).toHaveAttribute('href', '/careers/1/edit');
  expect(screen.getByText('2020')).toBeInTheDocument();
  expect(screen.getByText('2026')).toBeInTheDocument();
  expect(screen.getByText('→')).toBeInTheDocument();
});

test('the drawing is hidden from screen readers and out of the tab order', () => {
  const { container } = render(
    <MemoryRouter>
      <GanttChart rows={rows} pxPerYear={80} />
    </MemoryRouter>,
  );
  expect(container.querySelector('[data-slot="gantt-chart"]')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  for (const a of container.querySelectorAll('a')) expect(a).toHaveAttribute('tabindex', '-1');
});

test('no rows draws nothing', () => {
  const { container } = render(
    <MemoryRouter>
      <GanttChart rows={[]} pxPerYear={80} />
    </MemoryRouter>,
  );
  expect(container).toBeEmptyDOMElement();
});
