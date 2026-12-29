import { expect, test } from 'vitest';

import type { Application } from './application-data';
import {
  activeApplications,
  deadlinesWithin,
  skillCategoryStats,
  statusSlices,
  topSkills,
} from './dashboard-data';
import type { SkillWithUsage } from './skill-data';

const app = (id: number, status: Application['status'], deadline: string | null): Application => ({
  id,
  companyName: `Company ${String(id)}`,
  position: null,
  postingUrl: null,
  deadline,
  status,
  memo: null,
});
const apps = [
  app(1, 'drafting', '2026-11-18'),
  app(2, 'drafting', '2026-11-30'),
  app(3, 'drafting', '2026-11-10'),
  app(4, 'submitted', '2026-11-17'),
  app(5, 'rejected', null),
  app(6, 'withdrawn', null),
  app(7, 'offer', null),
];

test('active applications leave out the closed ones', () => {
  expect(activeApplications(apps).map((a) => a.id)).toEqual([1, 2, 3, 4, 7]);
});

test('deadlines within the window count only drafts from today on', () => {
  expect(deadlinesWithin(apps, '2026-11-16', 7).map((a) => a.id)).toEqual([1]);
  expect(deadlinesWithin(apps, '2026-11-18', 7).map((a) => a.id)).toEqual([1]);
});

test('deadlines within the window follow the exact time (#522)', () => {
  const at = (id: number, deadline: string, deadlineTime: string) => ({
    ...app(id, 'drafting', deadline),
    deadlineTime,
  });
  const drafts = [
    at(1, '2026-11-16', '00:00'),
    at(2, '2026-11-16', '09:00'),
    at(3, '2026-11-16', '18:00'),
    at(4, '2026-11-24', '00:00'),
    { ...app(5, 'drafting', null), deadlineKind: 'rolling' as const },
  ];
  expect(deadlinesWithin(drafts, '2026-11-16', 7, '10:00').map((a) => a.id)).toEqual([3, 4]);
});

test('every status gets a slice, empty ones with 0', () => {
  const slices = statusSlices(apps);
  expect(slices).toHaveLength(9);
  expect(slices.find((s) => s.label === 'Drafting')?.value).toBe(3);
  expect(slices.find((s) => s.label === 'Second interview')?.value).toBe(0);
});

const skill = (
  id: number,
  name: string,
  category: SkillWithUsage['category'],
  proficiency: number,
  usedMonths: number,
): SkillWithUsage => ({ id, name, category, proficiency, memo: null, projects: [], usedMonths });
const skills = [
  skill(1, 'TypeScript', 'language', 5, 30),
  skill(2, 'Go', 'language', 2, 6),
  skill(3, 'React', 'framework', 4, 24),
  skill(4, 'SQL', 'database', 4, 24),
];

test('category stats average proficiency and months, skipping empty categories', () => {
  expect(skillCategoryStats(skills)).toEqual([
    { label: 'Language', proficiency: 3.5, usedMonths: 18, count: 2 },
    { label: 'Framework / library', proficiency: 4, usedMonths: 24, count: 1 },
    { label: 'Database', proficiency: 4, usedMonths: 24, count: 1 },
  ]);
});

test('top skills sort by proficiency, then months, then name', () => {
  expect(topSkills(skills, 3).map((s) => s.name)).toEqual(['TypeScript', 'React', 'SQL']);
});
