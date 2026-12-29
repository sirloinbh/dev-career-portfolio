import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', {
    drafting: 0,
    submitted: 0,
    inProgress: 0,
    deadlineToday: 0,
  });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'No open applications',
    items: [],
    empty: true,
    path: '/today',
  });
});

test('today_summary: open applications', () => {
  const s = formatTodaySummary('2026-12-03', {
    drafting: 2,
    submitted: 3,
    inProgress: 0,
    deadlineToday: 1,
  });
  assert.equal(s.headline, '2 drafting, 3 submitted');
  assert.deepEqual(s.items, [
    { label: 'Drafting', value: '2' },
    { label: 'Submitted', value: '3' },
    { label: 'Deadline today', value: '1' },
  ]);
  assert.equal(s.empty, false);
});

test('today_summary: only applications past Submitted are not "no open applications" (#538)', () => {
  const s = formatTodaySummary('2026-12-03', {
    drafting: 0,
    submitted: 0,
    inProgress: 2,
    deadlineToday: 0,
  });
  assert.equal(s.headline, '2 in progress');
  assert.deepEqual(s.items, [{ label: 'In progress', value: '2' }]);
  assert.equal(s.empty, false);
  assert.equal(s.path, '/today');
});
