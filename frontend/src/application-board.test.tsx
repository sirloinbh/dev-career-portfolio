import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import type { Application } from './application-data';
import { preloadPages } from './pages';
import { must } from './test/must';
import { parseRequest, unexpectedRequest } from './test/route';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All companies here are made up for the test.
const row = (id: number, companyName: string, status: Application['status']): Application => ({
  id,
  companyName,
  position: '백엔드',
  postingUrl: null,
  deadline: '2026-11-20',
  status,
  memo: null,
});

function serve(rows: Application[]) {
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const request = parseRequest(input, init);
      if (request.method === 'GET' && request.path === '/api/health') {
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-11-05' })));
      }
      if (request.method === 'GET' && request.path === '/api/applications') {
        return Promise.resolve(new Response(JSON.stringify({ applications: rows })));
      }
      const match = /^\/api\/applications\/(\d+)$/.exec(request.path);
      if (request.method === 'PUT' && match) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        puts.push({ url: request.path, body });
        const target = rows.find((item) => item.id === Number(match[1]));
        if (target) target.status = body['status'] as Application['status'];
        return Promise.resolve(new Response(JSON.stringify({ application: target })));
      }
      return unexpectedRequest(request);
    }),
  );
  return puts;
}

const open = () => {
  window.history.replaceState(null, '', '/applications');
  render(<App />);
};

const column = (name: string) => screen.getByRole('region', { name });
const cardOf = (name: string) => screen.getByRole('listitem', { name });

test('a wide screen shows one column per status group, each with its count', async () => {
  serve([
    row(1, '구름데이터', 'drafting'),
    row(2, '한빛소프트', 'submitted'),
    row(3, '바다물류', 'document_passed'),
    row(4, '숲게임즈', 'rejected'),
  ]);
  open();
  await screen.findByRole('group', { name: 'Application pipeline' });
  const counts = Object.fromEntries(
    ['Drafting', 'Submitted', 'Interviewing', 'Offer', 'Closed'].map((name) => [
      name,
      /Count: (\d+)/.exec(must(within(column(name)).getAllByRole('heading')[0]).textContent)?.[1],
    ]),
  );
  expect(counts).toEqual({
    Drafting: '1',
    Submitted: '2',
    Interviewing: '0',
    Offer: '0',
    Closed: '1',
  });
  expect(within(column('Submitted')).getByText('Document passed')).toBeInTheDocument();
  expect(
    within(column('Drafting')).getByText(/Due Nov 20, 2026 · (D-\d+|Due today|Overdue)/),
  ).toBeInTheDocument();
});

test('Move to changes the status with the other fields kept, and the card changes column', async () => {
  const puts = serve([row(1, '구름데이터', 'drafting')]);
  open();
  await screen.findByRole('group', { name: 'Application pipeline' });
  const user = userEvent.setup();
  await user.click(within(cardOf('구름데이터')).getByRole('button', { name: /Move 구름데이터/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Second interview' }));
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(must(puts[0]).url).toBe('/api/applications/1');
  expect(must(puts[0]).body).toEqual({
    companyName: '구름데이터',
    position: '백엔드',
    postingUrl: '',
    deadline: '2026-11-20',
    status: 'second_interview',
    memo: '',
  });
  await waitFor(() =>
    expect(within(column('Interviewing')).getByText('구름데이터')).toBeInTheDocument(),
  );
  expect(within(column('Drafting')).queryByText('구름데이터')).not.toBeInTheDocument();
  // The card is a new element in the other column; focus follows it (#537).
  await waitFor(() =>
    expect(
      within(cardOf('구름데이터')).getByRole('button', { name: /Move 구름데이터/ }),
    ).toHaveFocus(),
  );
});

test('Move to focuses the page heading when the filter hides the moved card (#537)', async () => {
  serve([row(1, '구름데이터', 'drafting'), row(2, '한빛소프트', 'drafting')]);
  window.history.replaceState(null, '', '/applications?filter=drafting');
  render(<App />);
  await screen.findByRole('group', { name: 'Application pipeline' });
  const user = userEvent.setup();
  await user.click(within(cardOf('구름데이터')).getByRole('button', { name: /Move 구름데이터/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Submitted' }));
  await waitFor(() =>
    expect(screen.queryByRole('listitem', { name: '구름데이터' })).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 1, name: 'Cover letters' })).toHaveFocus(),
  );
});

test("dropping a card on another column sets that group's first status; the same column does nothing", async () => {
  const puts = serve([row(1, '구름데이터', 'drafting')]);
  open();
  await screen.findByRole('group', { name: 'Application pipeline' });
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    effectAllowed: '',
  };
  fireEvent.dragStart(cardOf('구름데이터'), { dataTransfer });
  fireEvent.drop(column('Drafting'), { dataTransfer });
  expect(puts).toHaveLength(0);
  fireEvent.dragOver(column('Closed'), { dataTransfer });
  fireEvent.drop(column('Closed'), { dataTransfer });
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(must(puts[0]).body).toMatchObject({ status: 'rejected' });
});

test("a card's Tailor link opens that application's tailoring screen", async () => {
  serve([row(7, '구름데이터', 'drafting')]);
  open();
  await screen.findByRole('group', { name: 'Application pipeline' });
  expect(
    within(cardOf('구름데이터')).getByRole('link', { name: 'Tailor resume for 구름데이터' }),
  ).toHaveAttribute('href', '/applications/7/tailor');
});
