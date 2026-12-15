import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import type { ImportReport } from './job-posting-import-data';
import { preloadPages } from './pages';

beforeAll(async () => {
  await preloadPages();
}, 60_000);

// Names here are made up for the test.

const preview: ImportReport = {
  committed: false,
  imported: 0,
  sheets: [
    {
      name: '대기업',
      size: 'large',
      read: true,
      note: null,
      rows: 3,
      importable: 2,
      duplicates: 1,
      errors: 0,
    },
    {
      name: '중소·스타트업',
      size: 'small',
      read: true,
      note: null,
      rows: 2,
      importable: 1,
      duplicates: 0,
      errors: 1,
    },
    {
      name: '확인 메모',
      size: null,
      read: false,
      note: 'Not a posting sheet',
      rows: 0,
      importable: 0,
      duplicates: 0,
      errors: 0,
    },
  ],
  totals: { importable: 3, duplicates: 1, errors: 1, warnings: 0 },
  errors: [{ sheet: '중소·스타트업', row: 5, company: '', message: 'Company name is required' }],
  duplicates: [
    { sheet: '대기업', row: 3, company: '예시전자', message: 'Also in sheet "관심·유사 기업"' },
  ],
  warnings: [],
};

function serve() {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/health') return json({ today: '2026-12-05' });
      if (url.startsWith('/api/job-posting-import')) {
        calls.push(`${init?.method ?? 'GET'} ${url}`);
        return url.endsWith('commit=true')
          ? json({ ...preview, committed: true, imported: 3 })
          : json(preview);
      }
      return json({ applications: [] });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

const workbook = () =>
  new File(['x'], 'postings.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

test('the file is checked first, each sheet is reported, and then the valid rows are imported', async () => {
  const calls = serve();
  window.history.pushState({}, '', '/job-posting-import');
  render(<App />);
  const user = userEvent.setup();
  const check = await screen.findByRole('button', { name: 'Check file' });
  expect(check).toHaveProperty('disabled', true);
  await user.upload(screen.getByLabelText('Workbook (.xlsx)'), workbook());
  await user.click(check);

  const sheets = await screen.findByRole('list', { name: 'Sheets' });
  const items = within(sheets).getAllByRole('listitem');
  expect(items).toHaveLength(3);
  expect(items[0]?.textContent).toContain(
    'Large company: 3 rows, 2 to import, 1 duplicates, 0 errors',
  );
  expect(items[2]?.textContent).toContain('Skipped: Not a posting sheet');
  expect(screen.getByText(/중소·스타트업, row 5: Company name is required/)).toBeTruthy();
  expect(screen.getByText(/Also in sheet/)).toBeTruthy();
  expect(calls).toEqual(['POST /api/job-posting-import?commit=false']);

  await user.click(screen.getByRole('button', { name: 'Import 3 postings' }));
  expect(await screen.findByText('Imported 3 postings.')).toBeTruthy();
  expect(calls.at(-1)).toBe('POST /api/job-posting-import?commit=true');
  await waitFor(() => {
    expect(screen.queryByRole('button', { name: /^Import \d/ })).toBeNull();
  });
});

test('a file over 5 MB is refused in the browser', async () => {
  serve();
  window.history.pushState({}, '', '/job-posting-import');
  render(<App />);
  const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.xlsx');
  await userEvent.setup().upload(await screen.findByLabelText('Workbook (.xlsx)'), big);
  expect(await screen.findByText('File must be at most 5 MB')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Check file' })).toHaveProperty('disabled', true);
});
