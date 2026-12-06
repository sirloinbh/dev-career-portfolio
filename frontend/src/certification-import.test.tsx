import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import {
  type Certification,
  type CertManagerImport,
  emptyCertificationForm,
  importResultText,
  toCertificationForm,
  toCertificationInput,
} from './certification-data';
import { preloadPages } from './pages';

// The pages are lazy chunks (#357); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// All certifications here are made up for the test.

afterEach(() => {
  vi.unstubAllGlobals();
});

const typed: Certification = {
  id: 1,
  name: 'TOEIC',
  issuer: 'ETS',
  acquiredDate: '2025-03-09',
  expiryDate: null,
  score: '905',
  memo: null,
  certManagerId: null,
};
const imported: Certification = {
  id: 2,
  name: 'OPIc',
  issuer: 'ACTFL',
  acquiredDate: '2023-03-01',
  expiryDate: '2026-03-01',
  score: 'IH',
  memo: 'renew soon',
  certManagerId: 'OPIc|ACTFL',
};

/** A fake API: the import answers with `importReply` (a result or an error) and then lists `afterImport`. */
function serve(
  importReply: { status: number; body: object },
  afterImport: Certification[] = [typed, imported],
) {
  let rows = [typed];
  const calls: { method: string; url: string; body?: string | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body as string | undefined });
      const json = (body: unknown, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(body), { status }));
      if (url === '/api/health') return json({ today: '2026-11-05' });
      if (url === '/api/certifications/import-cert-manager') {
        if (importReply.status === 200) rows = afterImport;
        return json(importReply.body, importReply.status);
      }
      if (url === '/api/certifications') return json({ certifications: rows });
      // #356 One record, for a direct link to the edit page.
      const one = /^\/api\/certifications\/(\d+)$/.exec(url)?.[1];
      if (one)
        return json({ certification: [typed, imported].find((row) => row.id === Number(one)) });
      if (url === '/api/certifications/2/attachments') return json({ attachments: [] });
      return json({ error: 'unexpected' }, 500);
    }),
  );
  return calls;
}

const open = (path: string) => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

const result = (r: CertManagerImport) => ({ status: 200, body: { import: r } });

test('the import button copies the certifications and the list shows the new row with a badge', async () => {
  const calls = serve(result({ created: 1, updated: 0, unchanged: 0, skipped: 0 }));
  open('/certifications');
  await screen.findByRole('listitem', { name: 'TOEIC' });
  expect(screen.queryByText('From Cert Manager')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Import from Cert Manager' }));
  const row = await screen.findByRole('listitem', { name: 'OPIc' });
  expect(within(row).getByText('From Cert Manager')).toBeInTheDocument();
  expect(
    within(screen.getByRole('listitem', { name: 'TOEIC' })).queryByText('From Cert Manager'),
  ).not.toBeInTheDocument();
  expect(screen.getByText('Added 1, updated 0, 0 already up to date.')).toBeInTheDocument();
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
});

test('a second import reports that nothing changed, and skipped items are counted', async () => {
  serve(result({ created: 0, updated: 0, unchanged: 2, skipped: 1 }), [typed, imported]);
  open('/certifications');
  await screen.findByRole('listitem', { name: 'TOEIC' });
  await userEvent.click(screen.getByRole('button', { name: 'Import from Cert Manager' }));
  expect(await screen.findByText(/Added 0, updated 0, 2 already up to date\./)).toBeInTheDocument();
  expect(screen.getByText(/1 could not be copied/)).toBeInTheDocument();
});

test('when Cert Manager is not reachable the message shows and the button offers Try again', async () => {
  const calls = serve({ status: 503, body: { error: 'Cert Manager is not connected yet' } });
  open('/certifications');
  await screen.findByRole('listitem', { name: 'TOEIC' });
  await userEvent.click(screen.getByRole('button', { name: 'Import from Cert Manager' }));
  expect(
    await screen.findByText(
      'Could not import from Cert Manager. Cert Manager is not connected yet',
    ),
  ).toBeInTheDocument();
  // The list is unchanged.
  expect(screen.queryByRole('listitem', { name: 'OPIc' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(calls.filter((call) => call.method === 'POST')).toHaveLength(2));
});

test('an imported row has read-only imported fields and editable notes', async () => {
  serve(result({ created: 0, updated: 0, unchanged: 0, skipped: 0 }), [typed, imported]);
  // The edit page reads the same list, so load it with the imported row present.
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
      if (url === '/api/health') return json({ today: '2026-11-05' });
      if (url === '/api/certifications') return json({ certifications: [typed, imported] });
      if (url === '/api/certifications/2') return json({ certification: imported });
      if (url === '/api/certifications/2/attachments') return json({ attachments: [] });
      return json({});
    }),
  );
  open('/certifications/2/edit');
  const name = await screen.findByLabelText('Certification name');
  expect(name).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Issuer')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Date earned')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Expiry date')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Score or grade')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Notes')).not.toHaveAttribute('readonly');
  expect(screen.getByText(/come from Cert Manager/)).toBeInTheDocument();
});

test('a hand-typed row stays fully editable', async () => {
  serve(result({ created: 0, updated: 0, unchanged: 0, skipped: 0 }));
  open('/certifications/1/edit');
  expect(await screen.findByLabelText('Certification name')).not.toHaveAttribute('readonly');
  expect(screen.queryByText(/come from Cert Manager/)).not.toBeInTheDocument();
});

test('the form marker never reaches the API input, and the result text reads well', () => {
  const form = toCertificationForm(imported);
  expect(form.fromCertManager).toBe(true);
  expect(toCertificationForm(typed)).not.toHaveProperty('fromCertManager');
  expect(toCertificationInput(form)).not.toHaveProperty('fromCertManager');
  expect(toCertificationInput({ ...emptyCertificationForm, expiryDate: '' }).expiryDate).toBeNull();
  expect(importResultText({ created: 2, updated: 1, unchanged: 3, skipped: 0 })).toBe(
    'Added 2, updated 1, 3 already up to date.',
  );
});
