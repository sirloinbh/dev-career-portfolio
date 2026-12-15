import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { withApi } from './helpers.js';

const valid = { company: '예시기업', position: '프론트엔드 개발자' };

// Invalid input must be refused before any query runs.
function refusingPool() {
  return {
    query: async () => {
      throw new Error('validation should have stopped this request');
    },
  } as unknown as Pool;
}

async function expectRefused(body: unknown, message: string) {
  await withApi(refusingPool(), async (call) => {
    const { status, data } = await call('/api/job-postings', { method: 'POST', body });
    assert.equal(status, 400);
    assert.equal(data['error'], message);
  });
}

test('company and position are required text', async () => {
  await expectRefused({ ...valid, company: '  ' }, 'Company is required');
  await expectRefused({ ...valid, position: undefined }, 'Position is required');
  await expectRefused(
    { ...valid, position: 'a'.repeat(101) },
    'Position must be at most 100 characters',
  );
});

test('a pick-list value outside its list is refused with the allowed values', async () => {
  await expectRefused(
    { ...valid, fit: 'great' },
    'Fit must be one of high, medium, low_to_medium, entry_level, unverified',
  );
  await expectRefused(
    { ...valid, source: 'blog' },
    'Source must be one of wanted, jobkorea, company_site, headhunter, other',
  );
});

test('the deadline kind decides whether a date is needed', async () => {
  await expectRefused(
    { ...valid, deadlineKind: 'date' },
    'Deadline date is required when the deadline kind is date',
  );
  await expectRefused(
    { ...valid, deadlineKind: 'rolling', deadlineDate: '2026-12-20' },
    'Deadline date and time can be set only when the deadline kind is date',
  );
  await expectRefused(
    { ...valid, deadlineKind: 'date', deadlineDate: '2026-02-30' },
    'Deadline date must be a date in YYYY-MM-DD format',
  );
  await expectRefused(
    { ...valid, deadlineKind: 'date', deadlineDate: '2026-12-20', deadlineTime: '24:00' },
    'Deadline time must be a time in HH:MM format',
  );
});

test('minimum cannot exceed maximum for years and salary', async () => {
  await expectRefused(
    { ...valid, minYears: 5, maxYears: 3 },
    'Maximum years cannot be less than the minimum years',
  );
  await expectRefused(
    { ...valid, salaryMin: 6000, salaryMax: 5000 },
    'Maximum salary cannot be less than the minimum salary',
  );
  await expectRefused(
    { ...valid, minYears: 1.5 },
    'Minimum years must be a whole number from 0 to 60',
  );
});

test('the posting link must be a web address', async () => {
  await expectRefused(
    { ...valid, postingUrl: 'javascript:alert(1)' },
    'Posting link must start with http:// or https://',
  );
});

test('an id that is not a number is refused', async () => {
  await withApi(refusingPool(), async (call) => {
    const { status, data } = await call('/api/job-postings/abc');
    assert.equal(status, 400);
    assert.equal(data['error'], 'Invalid job posting ID');
  });
});
