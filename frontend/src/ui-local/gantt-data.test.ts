import { expect, test } from 'vitest';

import { barPlace, type GanttRow, yearSpan } from './gantt-data';

const row = (start: string, end: string): GanttRow => ({
  key: start,
  label: 'x',
  start,
  end,
  ongoing: false,
  to: '/x',
  periodText: '',
  tone: 'primary',
});

test('the axis spans whole years and is undefined with no rows', () => {
  expect(yearSpan([])).toBeUndefined();
  expect(yearSpan([row('2019-05-01', '2020-02-01'), row('2021-01-01', '2022-03-01')])).toEqual({
    first: 2019,
    last: 2022,
  });
});

test('a bar starts and ends at its dates as a share of the axis', () => {
  const span = { first: 2020, last: 2021 };
  expect(barPlace({ start: '2020-01-01', end: '2020-12-31' }, span)).toMatchObject({ left: 0 });
  const second = barPlace({ start: '2021-01-01', end: '2021-12-31' }, span);
  expect(second.left).toBeCloseTo(50, 0);
  expect(second.left + second.width).toBeCloseTo(100, 5);
});

test('overlapping rows overlap on the axis', () => {
  const span = { first: 2020, last: 2021 };
  const a = barPlace({ start: '2020-03-01', end: '2021-03-01' }, span);
  const b = barPlace({ start: '2020-09-01', end: '2021-09-01' }, span);
  expect(b.left).toBeLessThan(a.left + a.width);
});

test('a one-day entry still gets a visible bar', () => {
  const place = barPlace({ start: '2020-06-01', end: '2020-06-01' }, { first: 2015, last: 2025 });
  expect(place.width).toBe(0.5);
});
