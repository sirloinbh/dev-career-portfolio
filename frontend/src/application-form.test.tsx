import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import {
  type Application,
  applicationFieldOf,
  type DeleteSummary,
  emptyApplicationForm,
  toApplicationForm,
  toApplicationInput,
} from './application-data';
import { toast } from './components/ui/sonner';
import { preloadPages } from './pages';
import { must } from './test/must';
import { parseRequest, unexpectedRequest } from './test/route';
import { type ErrorBody, validation } from './test/server-errors';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All companies here are made up for the test.

afterEach(() => {
  act(() => {
    toast.dismiss();
  });
});

const cloud: Application = {
  id: 1,
  companyName: '구름데이터',
  position: '백엔드 개발',
  postingUrl: 'https://careers.example.com/jobs/12',
  deadline: '2026-11-20',
  status: 'drafting',
  memo: null,
};

type Call = { method: string; url: string; body: unknown };

/**
 * A small in-memory API: GET lists the rows, POST and PUT store the body, DELETE removes. `refuse`
 * answers the next POST or PUT with a 400 and that message, as the server would.
 */
function fakeApi(rows: Application[]) {
  const store = [...rows];
  const calls: Call[] = [];
  let refuse: ErrorBody | undefined;
  let deleteFails: { status: number; error: string } | undefined;
  let nextId = 100;
  let summary: DeleteSummary = {
    questions: 0,
    interviews: 0,
    requirements: false,
    resumeVersions: 0,
    highlightedProjects: 0,
  };
  let summaryFails = false;
  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      const { method, path: url, id } = request;
      const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method === 'GET' && url === '/api/health') return json({ today: '2026-11-05' });
      const known =
        (url === '/api/applications' && (method === 'GET' || method === 'POST')) ||
        (id !== null &&
          url === `/api/applications/${id}` &&
          (method === 'GET' || method === 'PUT' || method === 'DELETE')) ||
        (method === 'GET' && /^\/api\/applications\/\d+\/delete-summary$/.test(url));
      if (!known) return unexpectedRequest(request);
      calls.push({ method, url, body });
      if (refuse && (method === 'POST' || method === 'PUT')) {
        const refused = refuse;
        refuse = undefined;
        return json(refused, 400);
      }
      const index = store.findIndex((row) => row.id === id);
      // The delete dialog counts what goes with the application (#51, #532).
      if (url.endsWith('/delete-summary')) {
        if (summaryFails) return json({ error: 'Cannot connect to the database' }, 503);
        return json({ summary });
      }
      // GET one record (#356), as the server answers it.
      if (method === 'GET' && id !== null) {
        const found = store[index];
        return found ? json({ application: found }) : json({ error: 'Application not found' }, 404);
      }
      if (method === 'GET') return json({ applications: store });
      // The server stores blank text as NULL.
      const saved = (input: Application) =>
        Object.fromEntries(
          Object.entries(input).map(([key, value]) => [key, value === '' ? null : value]),
        ) as Application;
      if (method === 'POST') {
        const application = saved({ ...(body as Application), id: nextId++ });
        store.unshift(application);
        return json({ application }, 201);
      }
      if (index === -1) return json({ error: 'Application not found' }, 404);
      if (method === 'PUT') {
        store[index] = saved({ ...(body as Application), id: id as number });
        return json({ application: store[index] });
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
    setSummary: (counts: Partial<DeleteSummary>) => {
      summary = { ...summary, ...counts };
    },
    failSummary: () => {
      summaryFails = true;
    },
  };
}

function open(path: string) {
  window.history.replaceState(null, '', path);
  render(<App />);
}

const field = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

test('a new application starts as drafting, and blank fields are sent for the server to store as NULL', async () => {
  const api = fakeApi([]);
  open('/applications');
  fireEvent.click(await screen.findByRole('link', { name: 'Add application' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Add application' }),
  ).toBeInTheDocument();
  expect(field('Status')).toHaveValue('drafting');

  type('Company name', '한빛소프트');
  type('Notes', '추천 채용');
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Cover letters' }),
  ).toBeInTheDocument();
  expect(window.location.pathname).toBe('/applications');
  expect(api.calls.find((call) => call.method === 'POST')?.body).toMatchObject({
    companyName: '한빛소프트',
    position: '',
    postingUrl: '',
    deadline: null,
    status: 'drafting',
    memo: '추천 채용',
  });
  const list = await screen.findByRole('group', { name: 'Application list' });
  const item = within(list).getByRole('listitem', { name: '한빛소프트' });
  expect(item).toHaveTextContent('Drafting');
  expect(item).toHaveTextContent('No deadline');
  expect(item).toHaveTextContent('추천 채용');
  expect(await screen.findByText("Added '한빛소프트'")).toBeInTheDocument();
});

test('every field is sent as typed, and the status comes from the list', async () => {
  const api = fakeApi([]);
  open('/applications/new');
  await screen.findByRole('heading', { level: 1, name: 'Add application' });
  expect(
    within(field('Status'))
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual([
    'Considering',
    'Drafting',
    'Submitted',
    'Document passed',
    'First interview',
    'Second interview',
    'Offer',
    'Rejected',
    'Withdrawn',
  ]);
  type('Company name', '바다물류');
  type('Position', '프론트엔드');
  type('Job posting link', 'https://careers.example.com/jobs/7');
  type('Deadline', '2026-11-01');
  fireEvent.change(field('Status'), { target: { value: 'submitted' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  const item = await screen.findByRole('listitem', { name: '바다물류' });
  expect(api.calls.find((call) => call.method === 'POST')?.body).toMatchObject({
    companyName: '바다물류',
    position: '프론트엔드',
    postingUrl: 'https://careers.example.com/jobs/7',
    deadline: '2026-11-01',
    status: 'submitted',
    memo: '',
  });
  expect(item).toHaveTextContent('Submitted');
  expect(item).toHaveTextContent('Due Nov 1, 2026');
});

test('the server message is shown under the field it is about, and focus moves there', async () => {
  const api = fakeApi([]);
  open('/applications/new');
  await screen.findByRole('heading', { level: 1, name: 'Add application' });
  type('Company name', '한빛소프트');
  type('Job posting link', 'careers.example.com');
  api.refuseNext(
    validation(['postingUrl', 'Job posting link must start with http:// or https://']),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));

  await waitFor(() => expect(field('Job posting link')).toHaveAttribute('aria-invalid', 'true'));
  expect(field('Job posting link')).toHaveAccessibleDescription(
    'Job posting link must start with http:// or https://',
  );
  await waitFor(() => expect(field('Job posting link')).toHaveFocus());
  expect(field('Company name')).not.toHaveAttribute('aria-invalid');
  // The form keeps what was typed.
  expect(field('Company name')).toHaveValue('한빛소프트');
  expect(window.location.pathname).toBe('/applications/new');
});

test('an application is edited with its saved values filled in', async () => {
  const api = fakeApi([cloud]);
  open('/applications');
  fireEvent.click(await screen.findByRole('link', { name: 'Edit 구름데이터' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Edit application' }),
  ).toBeInTheDocument();
  // The heading shows while the item loads; the fields come with the form.
  await screen.findByRole('button', { name: 'Save' });
  expect(window.location.pathname).toBe('/applications/1/edit');
  expect(field('Company name')).toHaveValue('구름데이터');
  expect(field('Position')).toHaveValue('백엔드 개발');
  expect(field('Job posting link')).toHaveValue('https://careers.example.com/jobs/12');
  expect(field('Deadline')).toHaveValue('2026-11-20');
  expect(field('Status')).toHaveValue('drafting');
  expect(field('Notes')).toHaveValue('');

  fireEvent.change(field('Status'), { target: { value: 'submitted' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Cover letters' }),
  ).toBeInTheDocument();
  const put = api.calls.find((call) => call.method === 'PUT');
  expect(put?.url).toBe('/api/applications/1');
  expect(put?.body).toMatchObject({ status: 'submitted', deadline: '2026-11-20' });
  const item = await screen.findByRole('listitem', { name: '구름데이터' });
  expect(item).toHaveTextContent('Submitted');
  // Submitted shows the date alone, without the countdown.
  expect(item).toHaveTextContent('Due Nov 20, 2026');
  expect(item).not.toHaveTextContent('D-15');
});

test('clearing the deadline and the link stores no deadline and no link', async () => {
  const api = fakeApi([cloud]);
  open('/applications/1/edit');
  await screen.findByRole('heading', { level: 1, name: 'Edit application' });
  await screen.findByRole('button', { name: 'Save' });
  type('Deadline', '');
  type('Job posting link', '');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const item = await screen.findByRole('listitem', { name: '구름데이터' });
  expect(api.calls.find((call) => call.method === 'PUT')?.body).toMatchObject({
    deadline: null,
    postingUrl: '',
  });
  expect(item).toHaveTextContent('No deadline');
  expect(within(item).queryByRole('link', { name: /Job posting/ })).not.toBeInTheDocument();
});

test('the delete dialog names everything that goes with the application, and how to keep the record', async () => {
  const api = fakeApi([cloud]);
  api.setSummary({
    questions: 3,
    interviews: 2,
    requirements: true,
    resumeVersions: 1,
    highlightedProjects: 2,
  });
  open('/applications');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 구름데이터' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this application?' });
  await waitFor(() =>
    expect(dialog).toHaveTextContent(
      "'구름데이터' will be deleted with its 3 cover letter questions, 2 interviews with their notes, saved requirements, 1 tailored resume version, 2 project highlights, and status history. This cannot be undone.",
    ),
  );
  expect(dialog).toHaveTextContent('To keep the record, move it to Rejected or Withdrawn instead.');
  expect(api.calls.some((call) => call.url === '/api/applications/1/delete-summary')).toBe(true);
});

test('the delete dialog never implies an application is empty, and names every kind when it cannot count', async () => {
  const api = fakeApi([
    cloud,
    { ...cloud, id: 2, companyName: '바다물류', status: 'rejected' as const },
  ]);
  api.setSummary({ interviews: 1 });
  open('/applications');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 구름데이터' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this application?' });
  await waitFor(() =>
    expect(dialog).toHaveTextContent(
      "'구름데이터' will be deleted with its 1 interview with its notes and status history.",
    ),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  api.failSummary();
  fireEvent.click(screen.getByRole('button', { name: 'Delete 바다물류' }));
  const second = await screen.findByRole('dialog', { name: 'Delete this application?' });
  await waitFor(() =>
    expect(api.calls.filter((call) => call.url.endsWith('/delete-summary'))).toHaveLength(2),
  );
  expect(second).toHaveTextContent(
    "'바다물류' will be deleted with its cover letter questions, interviews with their notes, saved requirements, tailored resume versions, project highlights, and status history. This cannot be undone.",
  );
  // Already rejected: the record is where the advice would put it.
  expect(second).not.toHaveTextContent('To keep the record');
});

test('cancelling the delete dialog keeps the application', async () => {
  const api = fakeApi([cloud]);
  open('/applications');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 구름데이터' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this application?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(api.calls.some((call) => call.method === 'DELETE')).toBe(false);
  expect(api.store).toHaveLength(1);
  expect(screen.getByRole('listitem', { name: '구름데이터' })).toBeInTheDocument();
});

test('confirming the delete removes the application and moves focus to the page title', async () => {
  const api = fakeApi([cloud]);
  open('/applications');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 구름데이터' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this application?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  expect(
    await screen.findByRole('heading', { name: 'No applications added yet' }),
  ).toBeInTheDocument();
  expect(api.calls.find((call) => call.method === 'DELETE')?.url).toBe('/api/applications/1');
  expect(api.store).toHaveLength(0);
  expect(await screen.findByText("Deleted '구름데이터'")).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 1, name: 'Cover letters' })).toHaveFocus(),
  );
});

test('a failed delete keeps the dialog open and the row on screen', async () => {
  const api = fakeApi([cloud]);
  api.failDeletes(503, 'Cannot connect to the database');
  open('/applications');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete 구름데이터' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this application?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  expect(
    await screen.findByText('Could not delete the application. Cannot connect to the database'),
  ).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Delete this application?' })).toBeInTheDocument();
  expect(screen.getByRole('listitem', { hidden: true, name: '구름데이터' })).toBeInTheDocument();
});

test('a half-typed deadline is sent as text the server refuses, not as no deadline', async () => {
  const api = fakeApi([]);
  open('/applications/new');
  await screen.findByRole('heading', { level: 1, name: 'Add application' });
  type('Company name', '한빛소프트');
  // A browser reads an unfinished date ("2026-11-__") as '' and flags it as bad input.
  Object.defineProperty(field('Deadline'), 'validity', { value: { badInput: true } });
  api.refuseNext(validation(['deadline', 'Deadline must be a date in YYYY-MM-DD format']));
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(field('Deadline')).toHaveFocus());
  expect(api.calls.find((call) => call.method === 'POST')?.body).toMatchObject({
    deadline: 'incomplete',
  });
  expect(field('Deadline')).toHaveAccessibleDescription(
    expect.stringContaining('Deadline must be a date in YYYY-MM-DD format'),
  );
  expect(api.store).toHaveLength(0);
});

test('the form can be filled and saved with the keyboard alone', async () => {
  const api = fakeApi([]);
  const user = userEvent.setup();
  open('/applications/new');
  await screen.findByRole('heading', { level: 1, name: 'Add application' });
  // Start from the back link just above the form, as a keyboard user would.
  screen.getByRole('link', { name: 'Application list' }).focus();
  await user.tab();
  expect(field('Company name')).toHaveFocus();
  await user.keyboard('숲게임즈');
  await user.tab();
  expect(field('Position')).toHaveFocus();
  await user.keyboard('게임 서버');
  await user.tab();
  expect(field('Job posting link')).toHaveFocus();
  await user.tab();
  expect(field('Deadline kind')).toHaveFocus();
  await user.tab();
  expect(field('Status')).toHaveFocus();
  await user.selectOptions(field('Status'), 'Rejected');
  await user.tab();
  expect(field('Deadline')).toHaveFocus();
  await user.tab();
  expect(field('Deadline time')).toHaveFocus();
  await user.tab();
  expect(field('Notes')).toHaveFocus();
  // Enter in a textarea is a new line, so the keyboard user tabs on to the submit button.
  await user.keyboard('불합격');
  await user.tab();
  // The posting details come after the notes; the keyboard user skips them to the submit button.
  const submit = screen.getByRole('button', { name: 'Add' });
  submit.focus();
  expect(submit).toHaveFocus();
  await user.keyboard('{Enter}');

  // Checked first, so a broken Enter fails here ("no POST") rather than as a missing heading.
  const posts = () => api.calls.filter((call) => call.method === 'POST');
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Cover letters' }),
  ).toBeInTheDocument();
  expect(must(posts()[0]).body).toMatchObject({
    companyName: '숲게임즈',
    position: '게임 서버',
    postingUrl: '',
    deadline: null,
    status: 'rejected',
    memo: '불합격',
  });
});

test('a validation path maps to the form field it names', () => {
  for (const field of Object.keys(emptyApplicationForm))
    expect(applicationFieldOf(field)).toBe(field);
  expect(applicationFieldOf('')).toBeUndefined();
  expect(applicationFieldOf('toString')).toBeUndefined();
  expect(applicationFieldOf('items.0.name')).toBeUndefined();
});

test('form values become the API input and back', () => {
  expect(toApplicationInput({ ...emptyApplicationForm, deadline: '' }).deadline).toBeNull();
  expect(toApplicationInput({ ...emptyApplicationForm, deadline: '2026-11-20' }).deadline).toBe(
    '2026-11-20',
  );
  expect(toApplicationForm({ ...cloud, position: null, postingUrl: null, deadline: null })).toEqual(
    {
      ...emptyApplicationForm,
      companyName: '구름데이터',
      status: 'drafting',
    },
  );
});
