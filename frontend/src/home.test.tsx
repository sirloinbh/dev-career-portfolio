import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';

import { EditHome, HomeScreen } from './home';
import { TestQueryProvider } from './test/query';

// #452: the owner's Home page and its edit form.

const saved = {
  headline: 'Full-stack engineer',
  introduction: 'I split big work into **small steps**.',
  resume: '# Demo Person\n\n## Career\n\n- Company A',
  updatedAt: '2026-12-16T00:00:00.000Z',
};
afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

const empty = { headline: null, introduction: null, resume: null, updatedAt: null };

const json = (body: object, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function renderAt(path: string) {
  return render(
    <TestQueryProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<HomeScreen editPath="/home/edit" />} />
          <Route path="/home/edit" element={<EditHome homePath="/" />} />
        </Routes>
      </MemoryRouter>
    </TestQueryProvider>,
  );
}

test('Home shows the headline, the introduction and the resume as Markdown', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => json(saved)),
  );
  renderAt('/');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Full-stack engineer' }),
  ).toBeInTheDocument();
  expect(screen.getByText('small steps').tagName).toBe('STRONG');
  expect(screen.getByRole('heading', { level: 3, name: 'Demo Person' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 4, name: 'Career' })).toBeInTheDocument();
  expect(screen.getByRole('listitem')).toHaveTextContent('Company A');
});

test('an empty Home page invites the owner to write it', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => json(empty)),
  );
  renderAt('/');
  expect(await screen.findByText('No introduction yet')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Write the Home page' })).toHaveAttribute(
    'href',
    '/home/edit',
  );
});

test('a failed load says so and offers a retry', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => json({ error: 'Database down' }, 500)),
  );
  renderAt('/');
  expect(
    await screen.findByText(/Could not load the Home page: Database down/),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /retry|try again/i })).toBeInTheDocument();
});

test('editing saves the three texts with PUT and goes back to Home', async () => {
  let current: object = saved;
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      current = { ...(JSON.parse(String(init.body)) as object), updatedAt: saved.updatedAt };
      return json(current);
    }
    return json(current);
  });
  vi.stubGlobal('fetch', fetchMock);
  renderAt('/home/edit');
  const headline = await screen.findByLabelText('One-line introduction');
  expect(headline).toHaveValue('Full-stack engineer');
  expect(screen.getByLabelText('Resume')).toHaveValue(saved.resume);
  fireEvent.change(headline, { target: { value: 'Product engineer' } });
  fireEvent.change(screen.getByLabelText('Introduction'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Product engineer' }),
  ).toBeInTheDocument();
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(String(put?.[0])).toContain('/api/home');
  expect(JSON.parse(String(put?.[1]?.body))).toEqual({
    headline: 'Product engineer',
    introduction: '',
    resume: saved.resume,
  });
});

test('a refused field shows its message under the field', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PUT'
        ? json(
            {
              error: 'One-line introduction must be at most 200 characters',
              fields: [
                {
                  path: 'headline',
                  message: 'One-line introduction must be at most 200 characters',
                },
              ],
            },
            400,
          )
        : json(saved),
    ),
  );
  renderAt('/home/edit');
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
  expect(
    await screen.findByText('One-line introduction must be at most 200 characters'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('One-line introduction')).toHaveAttribute('aria-invalid', 'true');
});

test('the one-line introduction counter is linked to the field and marks it over the limit', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => json(saved)),
  );
  renderAt('/home/edit');
  const headline = await screen.findByLabelText('One-line introduction');
  expect(headline).toHaveAccessibleDescription('19/200');
  expect(headline).not.toHaveAttribute('aria-invalid');
  fireEvent.change(headline, { target: { value: 'a'.repeat(203) } });
  expect(headline).toHaveAccessibleDescription('203/200 · 3 over the limit');
  expect(headline).toHaveAttribute('aria-invalid', 'true');
});

test('typing survives a background refetch that fails', async () => {
  const fetchMock = vi.fn(() => json(saved));
  vi.stubGlobal('fetch', fetchMock);
  renderAt('/home/edit');
  const resume = await screen.findByLabelText('Resume');
  fireEvent.change(resume, { target: { value: 'A long new resume' } });

  // The window gets focus again after the data went stale (30 s), while the API is down.
  fetchMock.mockImplementation(() => json({ error: 'Database down' }, 500));
  vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ['Date'] });
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  // Let the failed answer reach the screen.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(screen.queryByText(/Could not load the Home page/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Resume')).toHaveValue('A long new resume');
});

test('Edit Home without data still shows the failed load', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => json({ error: 'Database down' }, 500)),
  );
  renderAt('/home/edit');
  expect(
    await screen.findByText(/Could not load the Home page: Database down/),
  ).toBeInTheDocument();
});

test('Cancel and a reload ask before changed text is lost, and not without a change', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => json(saved)),
  );
  renderAt('/home/edit');
  const introduction = await screen.findByLabelText('Introduction');
  const warns = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(warns()).toBe(false);
  fireEvent.change(introduction, { target: { value: 'New text' } });
  expect(warns()).toBe(true);
  fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
  expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(introduction).toHaveValue('New text');

  fireEvent.change(introduction, { target: { value: saved.introduction } });
  expect(warns()).toBe(false);
  fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
  expect(await screen.findByRole('heading', { level: 1, name: saved.headline })).toBeVisible();
});
