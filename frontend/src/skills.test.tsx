import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import {
  groupSkills,
  groupSkillsByLevel,
  proficiencyText,
  type Skill,
  type SkillWithUsage,
} from './skill-data';
import { findLive, getLive } from './test/live';
import { must } from './test/must';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All skills here are made up for the test.

const skill = (id: number, name: string, category: Skill['category'], proficiency: number) => ({
  projects: [],
  usedMonths: 0,
  id,
  name,
  category,
  proficiency,
  memo: null,
});

const typescript: Skill = { ...skill(1, 'TypeScript', 'language', 5), memo: '실무 4년' };
const go = skill(2, 'Go', 'language', 3);
const postgres = skill(3, 'PostgreSQL', 'database', 4);
const docker = skill(4, 'Docker', 'infrastructure', 2);

/** Answers /api/skills with `skills` (or an error) and /api/health with a date. */
function serve(skills: { status: number; body: object } | 'offline') {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/health') {
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-11-05' })));
      }
      if (skills === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(new Response(JSON.stringify(skills.body), { status: skills.status }));
    }),
  );
}

/** The skills listed under a category heading such as "Language 2 entries". */
const groupList = (heading: string) =>
  within(
    screen.getByRole('heading', { level: 2, name: heading }).parentElement as HTMLElement,
  ).getByRole('list');

function openSkills() {
  window.history.replaceState(null, '', '/skills');
  render(<App />);
}

test('the main menu leads to the skill list', async () => {
  serve({ status: 200, body: { skills: [] } });
  window.history.replaceState(null, '', '/');
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  // One Profile item opens the first tab; the other areas are tabs above the list (#293).
  fireEvent.click(within(menu).getByRole('link', { name: 'Profile' }));
  const tabs = screen.getByRole('navigation', { name: 'Profile sections' });
  fireEvent.click(within(tabs).getByRole('link', { name: 'Skills' }));
  expect(window.location.pathname).toBe('/skills');
  expect(await screen.findByRole('heading', { level: 1, name: 'Skills' })).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(within(tabs).getByRole('link', { name: 'Skills' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('skills are grouped by category in the fixed order, empty categories left out', async () => {
  // Deliberately out of category order: the groups must follow the fixed order.
  serve({ status: 200, body: { skills: [docker, typescript, go, postgres] } });
  openSkills();
  await screen.findByRole('heading', { level: 2, name: 'Language 2 entries' });
  expect(getLive('status')).toHaveTextContent('4 entries');
  expect(screen.getByRole('region', { name: 'Skills' })).toHaveAttribute('aria-busy', 'false');
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual(['Language 2 entries', 'Database 1 entry', 'Infrastructure / cloud 1 entry']);
  // Groups are not landmarks, so the landmark list is not crowded with six categories.
  expect(screen.queryByRole('region', { name: /Language/ })).not.toBeInTheDocument();
  const languages = groupList('Language 2 entries');
  expect(
    within(languages)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(['TypeScript', 'Go']);
  expect(screen.queryByRole('heading', { name: /프레임워크/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Tool/ })).not.toBeInTheDocument();
});

test('the Level view groups every skill under one level with its meaning, Expert first', async () => {
  const ruby = skill(5, 'Ruby', 'language', 3);
  serve({ status: 200, body: { skills: [docker, ruby, typescript, go, postgres] } });
  openSkills();
  await screen.findByRole('heading', { level: 2, name: 'Language 3 entries' });
  fireEvent.change(screen.getByLabelText('Group by'), { target: { value: 'level' } });
  expect(window.location.search).toBe('?group=level');
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual([
    'Expert (5/5) 1 entry',
    'Advanced (4/5) 1 entry',
    'Working (3/5) 2 entries',
    'Basic (2/5) 1 entry',
  ]);
  // The meaning is shown, empty levels are left out, and each skill appears once with its category.
  expect(screen.getByText('I can solve hard problems and teach the team')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Beginner/ })).not.toBeInTheDocument();
  expect(screen.getAllByRole('listitem', { name: /./ })).toHaveLength(5);
  const working = groupList('Working (3/5) 2 entries');
  expect(
    within(working)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(['Ruby', 'Go']);
  expect(within(working).getAllByText('Language')).toHaveLength(2);
});

test('the Level view is restored from the address and the default stays by category', async () => {
  serve({ status: 200, body: { skills: [typescript, postgres] } });
  window.history.replaceState(null, '', '/skills?group=level');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 2, name: /^Expert/ })).toBeInTheDocument();
  expect(screen.getByLabelText('Group by')).toHaveValue('level');
  fireEvent.change(screen.getByLabelText('Group by'), { target: { value: 'category' } });
  expect(window.location.search).toBe('');
  expect(await screen.findByRole('heading', { level: 2, name: /^Language/ })).toBeInTheDocument();
});

test('groupSkillsByLevel orders the levels from Expert to Beginner and skips empty ones', () => {
  const groups = groupSkillsByLevel([go, docker, typescript]);
  expect(groups.map((group) => [group.level.name, group.skills.length])).toEqual([
    ['Expert', 1],
    ['Working', 1],
    ['Basic', 1],
  ]);
});

test('a skill shows its proficiency as dots, a short count and a full sentence', async () => {
  serve({ status: 200, body: { skills: [typescript, go] } });
  openSkills();
  const item = await screen.findByRole('listitem', { name: 'TypeScript' });
  expect(within(item).getByText('Proficiency 5 of 5, Expert')).toHaveClass('sr-only');
  // The short count is for the eye only; a screen reader hears the sentence alone.
  expect(within(item).getByText('5/5 · Expert')).toHaveAttribute('aria-hidden', 'true');
  const weaker = screen.getByRole('listitem', { name: 'Go' });
  expect(within(weaker).getByText('Proficiency 3 of 5, Working')).toBeInTheDocument();
  // Three of the five dots are filled.
  const dots = weaker.querySelectorAll('[aria-hidden] > span');
  expect(dots).toHaveLength(5);
  expect([...dots].filter((dot) => dot.classList.contains('bg-foreground'))).toHaveLength(3);
});

test('a memo is shown with its label only when it was entered', async () => {
  serve({ status: 200, body: { skills: [typescript, go] } });
  openSkills();
  const withMemo = await screen.findByRole('listitem', { name: 'TypeScript' });
  expect(within(withMemo).getByRole('term')).toHaveTextContent('Notes');
  expect(within(withMemo).getByRole('definition')).toHaveTextContent('실무 4년');
  const withoutMemo = screen.getByRole('listitem', { name: 'Go' });
  expect(within(withoutMemo).queryByRole('term')).not.toBeInTheDocument();
});

test('a placeholder shows while the list loads', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => {})),
  );
  openSkills();
  expect(getLive('status')).toHaveTextContent('Loading skills');
  expect(screen.getByRole('region', { name: 'Skills' })).toHaveAttribute('aria-busy', 'true');
});

test('an empty list explains what will appear', async () => {
  serve({ status: 200, body: { skills: [] } });
  openSkills();
  expect(await screen.findByRole('heading', { name: 'No skills added yet' })).toBeInTheDocument();
  expect(getLive('status')).toHaveTextContent('0 entries');
  expect(screen.queryByRole('heading', { level: 2, name: /entr(y|ies)$/ })).not.toBeInTheDocument();
});

test('a server error is shown in English', async () => {
  serve({ status: 503, body: { error: 'Cannot connect to the database' } });
  openSkills();
  expect(await findLive('alert')).toHaveTextContent(
    'Could not load skills. Cannot connect to the database',
  );
});

test('an error without a server message still says what failed', async () => {
  serve({ status: 502, body: {} });
  openSkills();
  expect(await findLive('alert')).toHaveTextContent(
    'Could not load skills. Could not process the request',
  );
});

test('an unreachable server is shown in English', async () => {
  serve('offline');
  openSkills();
  expect(await findLive('alert')).toHaveTextContent(
    'Could not load skills. Cannot reach the server',
  );
});

test('grouping keeps the API order within a group', () => {
  expect(groupSkills([])).toEqual([]);
  const groups = groupSkills([postgres, go, typescript]);
  expect(groups.map((group) => group.category)).toEqual(['language', 'database']);
  // The API sends the strongest first; the screen does not re-sort.
  expect(must(groups[0]).skills.map((item) => item.name)).toEqual(['Go', 'TypeScript']);
  expect(proficiencyText(1)).toBe('Proficiency 1 of 5, Beginner');
});

test('a skill shows the projects that used it and the time they cover (#225)', async () => {
  const used: SkillWithUsage = {
    ...typescript,
    usedMonths: 19,
    projects: [
      { id: 7, name: '주문 정산 자동화', startDate: '2026-01-01', endDate: null },
      { id: 5, name: '사내 위키 검색', startDate: '2020-01-01', endDate: '2021-06-30' },
    ],
  };
  serve({ status: 200, body: { skills: [used, skill(2, 'Go', 'language', 3)] } });
  openSkills();
  await screen.findByRole('heading', { level: 2, name: 'Language 2 entries' });
  const list = groupList('Language 2 entries');
  const item = within(list).getByRole('listitem', { name: 'TypeScript' });
  expect(item).toHaveTextContent('2 projects · 1 year 7 months');
  expect(item).toHaveTextContent('주문 정산 자동화, 사내 위키 검색');
  // A skill no project used shows no usage block.
  const unused = within(list).getByRole('listitem', { name: 'Go' });
  expect(unused).not.toHaveTextContent('Used in');
  expect(unused).not.toHaveTextContent('Projects');
});
