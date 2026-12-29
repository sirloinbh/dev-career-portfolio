import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import type { Career } from './career-data';
import { toast } from './components/ui/sonner';
import { preloadPages } from './pages';
import { emptyProjectForm, type Project, withoutGoneLinks } from './project-data';
import { findLive } from './test/live';
import { parseRequest, unexpectedRequest } from './test/route';
import { type ErrorBody, validation } from './test/server-errors';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All projects here are made up for the test.

afterEach(() => {
  careerRows = [];
  skillRows.splice(3);
  act(() => {
    toast.dismiss();
  });
});

const past: Project = {
  id: 1,
  name: '사내 위키 검색',
  organization: '한빛소프트',
  careerId: null,
  startDate: '2021-03-02',
  endDate: '2021-08-31',
  role: '프론트엔드',
  summary: null,
  contributions: null,
  skillIds: [1, 2],
  repositoryUrl: 'https://github.com/example/wiki',
  serviceUrl: null,
};

/** The skills the fake API lists for the Skills used picker; a POST to /api/skills adds one. */
const skillRows: { id: number; name: string }[] = [
  { id: 1, name: 'React' },
  { id: 2, name: 'Elasticsearch' },
  { id: 3, name: 'Redis' },
];

/** The careers the fake API lists for the Career picker. */
let careerRows: Career[] = [];

type Call = { method: string; url: string; body: unknown };

/**
 * A small in-memory API: GET lists the rows, POST and PUT store the body, DELETE removes. `refuse`
 * answers the next POST or PUT with a 400 and that message, as the server would.
 */
function fakeApi(rows: Project[]) {
  const store = [...rows];
  const calls: Call[] = [];
  let refuse: ErrorBody | undefined;
  let deleteFails: { status: number; error: string } | undefined;
  let nextId = 100;
  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      const { method, path: url, id } = request;
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method === 'GET' && url === '/api/health') return json({ today: '2026-11-05' });
      if (method === 'GET' && url === '/api/careers') return json({ careers: careerRows });
      if (url === '/api/skills' && method === 'GET') {
        return json({ skills: skillRows.map((row) => ({ ...row, projects: [], usedMonths: 0 })) });
      }
      if (url === '/api/skills' && method === 'POST') {
        const skill = { ...(body as { name: string }), id: 200 };
        skillRows.push(skill);
        calls.push({ method, url, body });
        return json({ skill }, 201);
      }
      const known =
        (url === '/api/projects' && (method === 'GET' || method === 'POST')) ||
        (id !== null &&
          url === `/api/projects/${id}` &&
          (method === 'GET' || method === 'PUT' || method === 'DELETE'));
      if (!known) return unexpectedRequest(request);
      calls.push({ method, url, body });
      if (refuse && (method === 'POST' || method === 'PUT')) {
        const refused = refuse;
        refuse = undefined;
        return json(refused, 400);
      }
      const index = store.findIndex((row) => row.id === id);
      // GET one record (#356), as the server answers it.
      if (method === 'GET' && id !== null) {
        const found = store[index];
        return found ? json({ project: found }) : json({ error: 'Project not found' }, 404);
      }
      if (method === 'GET') return json({ projects: store });
      // The server stores blank text as NULL.
      const saved = (input: Project) =>
        Object.fromEntries(
          Object.entries(input).map(([key, value]) => [key, value === '' ? null : value]),
        ) as Project;
      if (method === 'POST') {
        const project = saved({ ...(body as Project), id: nextId++ });
        store.unshift(project);
        return json({ project }, 201);
      }
      if (index === -1) return json({ error: 'Project not found' }, 404);
      if (method === 'PUT') {
        store[index] = saved({ ...(body as Project), id: id as number });
        return json({ project: store[index] });
      }
      if (method === 'DELETE' && deleteFails)
        return json({ error: deleteFails.error }, deleteFails.status);
      store.splice(index, 1);
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
  return {
    store,
    calls,
    refuseNext: (body: string | ErrorBody) => {
      refuse = typeof body === 'string' ? { error: body } : body;
    },
    failDeletes: (status: number, error: string) => {
      deleteFails = { status, error };
    },
  };
}

function open(path: string) {
  window.history.replaceState(null, '', path);
  render(<App />);
}

const field = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
/** Adds a skill from the list: type most of the name (an exact name is not offered), then pick the option. */
const pickSkill = async (name: string) => {
  type('Add a skill', name.slice(0, -1));
  fireEvent.click(await screen.findByRole('option', { name }));
};
const skillTag = (name: string) => screen.queryByRole('button', { name: `Remove ${name}` });
const toggleOngoing = () => fireEvent.click(screen.getByRole('switch', { name: 'Ongoing' }));
const postBody = (api: { calls: Call[] }) => api.calls.find((call) => call.method === 'POST')?.body;

test('a new project with no end date is sent as running and listed as Ongoing', async () => {
  const api = fakeApi([]);
  open('/projects');
  fireEvent.click(await screen.findByRole('link', { name: 'Add project' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Add project' })).toBeInTheDocument();

  type('Project name', '주문 정산 자동화');
  type('Role', '백엔드 개발');
  type('Start date', '2024-05-01');
  await pickSkill('React');
  await pickSkill('Redis');
  expect(screen.getByText('2 / 30 selected')).toBeInTheDocument();
  type('Repository link', 'https://github.com/example/settlement');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  expect(await screen.findByRole('heading', { level: 1, name: 'Projects' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/projects');
  expect(postBody(api)).toEqual({
    name: '주문 정산 자동화',
    organization: '',
    careerId: null,
    startDate: '2024-05-01',
    endDate: null,
    role: '백엔드 개발',
    summary: '',
    contributions: '',
    // The skills go as ids, in the order they were checked.
    skillIds: [1, 3],
    repositoryUrl: 'https://github.com/example/settlement',
    serviceUrl: '',
  });
  const item = await screen.findByRole('listitem', { name: '주문 정산 자동화' });
  expect(item).toHaveTextContent('May 1, 2024 – Present');
  expect(within(item).getByRole('link', { name: /Repository/ })).toHaveAttribute(
    'href',
    'https://github.com/example/settlement',
  );
  expect(await screen.findByText("Added '주문 정산 자동화'")).toBeInTheDocument();
});

test('the server message is shown under the field it is about, and focus moves there', async () => {
  const api = fakeApi([]);
  open('/projects/new');
  await screen.findByRole('heading', { level: 1, name: 'Add project' });
  type('Project name', '사내 위키 검색');
  type('Start date', '2021-03-02');
  type('Repository link', 'github.com/example/wiki');
  api.refuseNext(
    validation(['repositoryUrl', 'Repository link must start with http:// or https://']),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  await waitFor(() => expect(field('Repository link')).toHaveFocus());
  expect(field('Repository link')).toHaveAttribute('aria-invalid', 'true');
  expect(field('Repository link')).toHaveAccessibleDescription(
    expect.stringContaining('Repository link must start with http:// or https://'),
  );
  expect(field('Service link')).not.toHaveAttribute('aria-invalid');
  // The form keeps what was typed.
  expect(field('Project name')).toHaveValue('사내 위키 검색');
  expect(window.location.pathname).toBe('/projects/new');
});

test('a half-typed end date is sent as typed so the server refuses it', async () => {
  const api = fakeApi([]);
  open('/projects/new');
  await screen.findByRole('heading', { level: 1, name: 'Add project' });
  toggleOngoing();
  type('End date', '2023-12-');
  api.refuseNext(validation(['endDate', 'End date must be a date in YYYY-MM-DD format']));
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(field('End date')).toHaveFocus());
  expect(postBody(api)).toMatchObject({ endDate: '2023-12-' });
});

test('a project is edited with its saved values filled in', async () => {
  const api = fakeApi([past]);
  open('/projects');
  fireEvent.click(await screen.findByRole('link', { name: 'Edit 사내 위키 검색' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Edit project' }),
  ).toBeInTheDocument();
  // The heading shows while the item loads; the fields come with the form.
  await screen.findByRole('button', { name: 'Save' });
  expect(window.location.pathname).toBe('/projects/1/edit');
  expect(field('Project name')).toHaveValue('사내 위키 검색');
  expect(field('End date')).toHaveValue('2021-08-31');
  expect(await screen.findByRole('button', { name: 'Remove React' })).toBeInTheDocument();
  expect(skillTag('Elasticsearch')).toBeInTheDocument();
  expect(skillTag('Redis')).not.toBeInTheDocument();
  expect(field('Repository link')).toHaveValue('https://github.com/example/wiki');
  expect(field('Service link')).toHaveValue('');

  await pickSkill('Redis');
  type('Repository link', '');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Projects' })).toBeInTheDocument();
  const put = api.calls.find((call) => call.method === 'PUT');
  expect(put?.url).toBe('/api/projects/1');
  expect(put?.body).toMatchObject({
    skillIds: [1, 2, 3],
    repositoryUrl: '',
    endDate: '2021-08-31',
  });
  const item = await screen.findByRole('listitem', { name: '사내 위키 검색' });
  expect(item).toHaveTextContent('Redis');
  // The cleared link is gone from the list.
  expect(within(item).queryByRole('link', { name: /Repository/ })).not.toBeInTheDocument();
});

test('a refused edit shows the message under its field and stays on the form', async () => {
  const api = fakeApi([past]);
  open('/projects/1/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit project' });
  await screen.findByRole('button', { name: 'Save' });
  type('Start date', '2022-01-03');
  api.refuseNext(validation(['endDate', 'End date cannot be earlier than start date']));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(field('End date')).toHaveFocus());
  expect(field('End date')).toHaveAccessibleDescription(
    expect.stringContaining('End date cannot be earlier than start date'),
  );
  expect(api.calls.find((call) => call.method === 'PUT')?.url).toBe('/api/projects/1');
  expect(field('Start date')).toHaveValue('2022-01-03');
  expect(window.location.pathname).toBe('/projects/1/edit');
});

test('saving a project deleted after the form opened says it is gone', async () => {
  const api = fakeApi([past]);
  open('/projects/1/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit project' });
  await screen.findByRole('button', { name: 'Save' });
  // Someone else deleted it after the form loaded.
  api.store.splice(0, 1);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await findLive('alert')).toHaveTextContent('Project not found');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus());
  expect(window.location.pathname).toBe('/projects/1/edit');
});

test('turning Ongoing on for a finished project clears the end date and makes it Ongoing', async () => {
  const api = fakeApi([past]);
  open('/projects/1/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit project' });
  await screen.findByRole('button', { name: 'Save' });
  toggleOngoing();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const item = await screen.findByRole('listitem', { name: '사내 위키 검색' });
  expect(api.calls.find((call) => call.method === 'PUT')?.body).toMatchObject({ endDate: null });
  expect(item).toHaveTextContent('Mar 2, 2021 – Present');
});

test('cancelling the delete dialog keeps the project', async () => {
  const api = fakeApi([past]);
  open('/projects');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 사내 위키 검색' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this project?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(api.calls.some((call) => call.method === 'DELETE')).toBe(false);
  expect(api.store).toHaveLength(1);
  expect(screen.getByRole('listitem', { name: '사내 위키 검색' })).toBeInTheDocument();
});

test('confirming the delete removes the project and moves focus to the page title', async () => {
  const api = fakeApi([past]);
  open('/projects');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 사내 위키 검색' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this project?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('heading', { name: 'No projects added yet' })).toBeInTheDocument();
  expect(api.calls.find((call) => call.method === 'DELETE')?.url).toBe('/api/projects/1');
  expect(api.store).toHaveLength(0);
  expect(await screen.findByText("Deleted '사내 위키 검색'")).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 1, name: 'Projects' })).toHaveFocus(),
  );
});

test('a failed delete keeps the dialog open and the row on screen', async () => {
  const api = fakeApi([past]);
  api.failDeletes(503, 'Cannot connect to the database');
  open('/projects');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 사내 위키 검색' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this project?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  expect(
    await screen.findByText('Could not delete the project. Cannot connect to the database'),
  ).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Delete this project?' })).toBeInTheDocument();
  expect(
    screen.getByRole('listitem', { hidden: true, name: '사내 위키 검색' }),
  ).toBeInTheDocument();
});

test("a project is linked to a career picked in the form, and the list shows that career's company", async () => {
  careerRows = [
    {
      id: 5,
      company: '한빛소프트',
      department: null,
      position: null,
      employmentType: 'full_time',
      startDate: '2024-01-02',
      endDate: null,
      duties: null,
      achievements: null,
    },
  ];
  const api = fakeApi([]);
  open('/projects/new');
  expect(await screen.findByRole('heading', { level: 1, name: 'Add project' })).toBeInTheDocument();

  type('Project name', '결제 리뉴얼');
  type('Start date', '2024-02-01');
  const picker = screen.getByLabelText('Career');
  // The option appears once the career list has loaded.
  await within(picker).findByRole('option', { name: '한빛소프트 (2024)' });
  expect(
    within(picker).getByRole('option', { name: 'No career (side project, school)' }),
  ).toBeInTheDocument();
  fireEvent.change(picker, { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  const item = await screen.findByRole('listitem', { name: '결제 리뉴얼' });
  expect(postBody(api)).toMatchObject({ careerId: 5 });
  expect(item).toHaveTextContent('한빛소프트');
});

test('a skill that is not in the list is added from the form and tagged; a known name just gets tagged', async () => {
  const api = fakeApi([]);
  open('/projects/new');
  await screen.findByRole('heading', { level: 1, name: 'Add project' });
  await pickSkill('React');
  fireEvent.click(screen.getByRole('button', { name: 'Remove React' }));

  // A name already in the list (letter case and spaces ignored) is added, and nothing is created.
  type('Add a skill', '  redis ');
  fireEvent.click(screen.getByRole('button', { name: 'Add skill' }));
  expect(
    await screen.findByText('Redis is already in your skills list, so it is added.'),
  ).toBeInTheDocument();
  expect(skillTag('Redis')).toBeInTheDocument();
  expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

  // A new name is created as "Other", level 1, then checked.
  type('Add a skill', 'Terraform');
  fireEvent.click(screen.getByRole('button', { name: 'Add skill' }));
  expect(await screen.findByRole('button', { name: 'Remove Terraform' })).toBeInTheDocument();
  const created = api.calls.find((call) => call.url === '/api/skills' && call.method === 'POST');
  expect(created?.body).toEqual({ name: 'Terraform', category: 'other', proficiency: 1, memo: '' });

  type('Project name', 'Infra work');
  type('Start date', '2024-05-01');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await screen.findByRole('heading', { level: 1, name: 'Projects' });
  const saved = api.calls.find((call) => call.url === '/api/projects' && call.method === 'POST');
  expect(saved?.body).toMatchObject({ skillIds: [3, 200] });
});

test('removing a tag drops the skill, and pressing Enter on typed text adds it without saving the form', async () => {
  const api = fakeApi([]);
  open('/projects/new');
  await screen.findByRole('heading', { level: 1, name: 'Add project' });
  await pickSkill('React');
  fireEvent.click(screen.getByRole('button', { name: 'Remove React' }));
  expect(skillTag('React')).not.toBeInTheDocument();
  expect(screen.getByText('0 / 30 selected')).toBeInTheDocument();

  type('Add a skill', 'Redis');
  fireEvent.keyDown(field('Add a skill'), { key: 'Enter' });
  expect(await screen.findByRole('button', { name: 'Remove Redis' })).toBeInTheDocument();
  expect(api.calls.some((call) => call.method === 'POST')).toBe(false);
});

test('removing a saved skill makes Cancel and a reload ask', async () => {
  fakeApi([past]);
  open('/projects/1/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit project' });
  await screen.findByRole('button', { name: 'Remove React' });
  expect(screen.getByRole('link', { name: 'Cancel' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove React' }));

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  const dialog = await screen.findByRole('dialog', { name: 'Discard what you typed?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
  const reload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(reload);
  expect(reload.defaultPrevented).toBe(true);
});

test('a date picked in the calendar makes Cancel ask', async () => {
  fakeApi([]);
  open('/projects/new');
  await screen.findByRole('heading', { level: 1, name: 'Add project' });
  expect(screen.getByRole('link', { name: 'Cancel' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Pick start date from a calendar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Today' }));
  expect(field('Start date')).not.toHaveValue('');
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  expect(
    await screen.findByRole('dialog', { name: 'Discard what you typed?' }),
  ).toBeInTheDocument();
});

test('a project whose skill and career were just deleted saves without them (#533)', async () => {
  // The cached project still names skill 9 and career 7; the lists no longer have them.
  const api = fakeApi([{ ...past, careerId: 7, skillIds: [1, 9] }]);
  open('/projects/1/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit project' });
  await screen.findByRole('button', { name: 'Remove React' });
  expect(field('Career')).toHaveValue('');
  await pickSkill('Redis');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { level: 1, name: 'Projects' });
  const put = api.calls.find((call) => call.method === 'PUT');
  expect(put?.body).toMatchObject({ careerId: null, skillIds: [1, 3] });
});

test('only links that are known to be gone are dropped before a save', () => {
  const initial = { ...emptyProjectForm, careerId: '7', skillIds: [1, 9] };
  const form = { ...initial, skillIds: [1, 9, 200] };
  // 200 was added in this form: it stays even when the skill list has not caught up.
  expect(withoutGoneLinks(form, initial, { skillIds: [1], careerIds: [2] })).toMatchObject({
    careerId: '',
    skillIds: [1, 200],
  });
  expect(withoutGoneLinks(form, initial, { skillIds: undefined, careerIds: undefined })).toEqual(
    form,
  );
});
