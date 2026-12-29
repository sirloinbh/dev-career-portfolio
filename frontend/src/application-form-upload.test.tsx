import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import type { DraftStream } from './ai-draft';
import { ApplicationFormUpload } from './application-form-upload';
import type { ApplicationFormFile } from './application-form-upload-data';
import { toast } from './components/ui/sonner';
import { failDeletes } from './test/delete-failure';
import { TestQueryProvider } from './test/query';

// File names and texts here are made up for the test.

afterEach(() => {
  vi.unstubAllGlobals();
});

const pdfForm: ApplicationFormFile = {
  id: 4,
  applicationId: null,
  filename: '지원서.pdf',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  extractedText: '1. Why us?\nAnswer in 500 characters.',
  createdAt: '2026-11-29T00:00:00Z',
  updatedAt: '2026-11-29T00:00:00Z',
};

/** A fake API holding the forms; an upload answers with `uploadStatus` and `uploadText` as the extracted text. */
function serve(
  initial: ApplicationFormFile[],
  uploadStatus = 201,
  uploadError = '',
  uploadText = '',
) {
  let forms = [...initial];
  const calls: { method: string; url: string; body?: BodyInit | null | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body });
      const json = (data: object, status = 200) =>
        Promise.resolve(new Response(JSON.stringify(data), { status }));
      if (url === '/api/application-forms') {
        if (method === 'POST') {
          if (uploadStatus !== 201) return json({ error: uploadError }, uploadStatus);
          const file = (init?.body as FormData).get('file') as File;
          const created = { ...pdfForm, id: 9, filename: file.name, extractedText: uploadText };
          forms = [created, ...forms];
          return json({ applicationForm: created }, 201);
        }
        return json({ applicationForms: forms });
      }
      if (url === '/api/application-forms/4' && method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as {
          extractedText: string;
          applicationId?: number | null;
        };
        forms = forms.map((form) =>
          form.id === 4
            ? {
                ...form,
                extractedText: body.extractedText.trim(),
                applicationId:
                  body.applicationId === undefined ? form.applicationId : body.applicationId,
                updatedAt: 'later',
              }
            : form,
        );
        return json({ applicationForm: forms.find((form) => form.id === 4) });
      }
      if (url === '/api/application-forms/4' && method === 'DELETE') {
        forms = forms.filter((form) => form.id !== 4);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.endsWith('/draft')) return json({ blocks: [] });
      if (url === '/api/applications') {
        return json({
          applications: [
            {
              id: 5,
              companyName: 'Cloud Data',
              position: null,
              postingUrl: null,
              deadline: null,
              status: 'drafting',
              memo: null,
            },
          ],
        });
      }
      return json({ error: 'unexpected' }, 500);
    }),
  );
  return calls;
}

const renderSection = (draftStream?: DraftStream) =>
  render(
    <TestQueryProvider>
      <ApplicationFormUpload {...(draftStream ? { draftStream } : {})} />
    </TestQueryProvider>,
  );

test('an uploaded form shows its extracted text and a download link', async () => {
  serve([pdfForm]);
  renderSection();
  const list = await screen.findByRole('list', { name: 'Application forms' });
  expect(within(list).getByText('지원서.pdf')).toBeInTheDocument();
  expect(within(list).getByRole('link', { name: 'Download 지원서.pdf' })).toHaveAttribute(
    'href',
    '/api/application-forms/4/file',
  );
  expect(within(list).getByRole('textbox')).toHaveValue('1. Why us?\nAnswer in 500 characters.');
});

test('with no form the section says so and names the limits', async () => {
  serve([]);
  renderSection();
  expect(await screen.findByText('No form uploaded yet.')).toBeInTheDocument();
  expect(screen.getByText(/Word \(\.docx\) and HWP forms are not supported/)).toBeInTheDocument();
});

test('a chosen file is uploaded, and a form without text asks for pasted text', async () => {
  const calls = serve([]);
  renderSection();
  await screen.findByText('No form uploaded yet.');
  const file = new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' });
  await userEvent.upload(screen.getByLabelText('Choose an application form file'), file);
  expect(await screen.findByText('scan.pdf')).toBeInTheDocument();
  expect(calls.some((call) => call.method === 'POST')).toBe(true);
  expect(screen.getByText(/No text was found in this file/)).toBeInTheDocument();
});

test('a file over 5 MB is refused in the browser without a request', async () => {
  const calls = serve([]);
  renderSection();
  await screen.findByText('No form uploaded yet.');
  const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.pdf', {
    type: 'application/pdf',
  });
  await userEvent.upload(screen.getByLabelText('Choose an application form file'), big);
  expect(await screen.findByText('File must be at most 5 MB')).toBeInTheDocument();
  expect(calls.some((call) => call.method === 'POST')).toBe(false);
});

test('the server message is shown when an upload is refused', async () => {
  serve([], 400, 'File must be a PDF, PNG, JPEG or WebP');
  renderSection();
  await screen.findByText('No form uploaded yet.');
  await userEvent.upload(
    screen.getByLabelText('Choose an application form file'),
    new File(['x'], 'a.pdf', { type: 'application/pdf' }),
  );
  expect(await screen.findByText('File must be a PDF, PNG, JPEG or WebP')).toBeInTheDocument();
});

test('the text can be corrected and saved, and saving needs a change', async () => {
  const calls = serve([pdfForm]);
  renderSection();
  const box = await screen.findByRole('textbox');
  const save = screen.getByRole('button', { name: 'Save text' });
  expect(save).toBeDisabled();
  await userEvent.clear(box);
  expect(save).toBeDisabled();
  await userEvent.type(box, 'Fixed text');
  expect(save).toBeEnabled();
  await userEvent.click(save);
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toBe(
      JSON.stringify({ extractedText: 'Fixed text' }),
    ),
  );
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Fixed text'));
  expect(screen.getByRole('button', { name: 'Save text' })).toBeDisabled();
});

test('a form is deleted after confirming', async () => {
  const calls = serve([pdfForm]);
  renderSection();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete 지원서.pdf' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.getByText('No form uploaded yet.')).toBeInTheDocument());
  expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
});

test('a form is linked to an application and unlinked again', async () => {
  const calls = serve([pdfForm]);
  renderSection();
  const select = await screen.findByLabelText('Application of 지원서.pdf');
  await userEvent.selectOptions(select, '5');
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toBe(
      JSON.stringify({ extractedText: pdfForm.extractedText, applicationId: 5 }),
    ),
  );
  await waitFor(() => expect(screen.getByLabelText('Application of 지원서.pdf')).toHaveValue('5'));
  await userEvent.selectOptions(screen.getByLabelText('Application of 지원서.pdf'), '');
  await waitFor(() => expect(screen.getByLabelText('Application of 지원서.pdf')).toHaveValue(''));
});

const oneAnswer: DraftStream = (_prompt, { onText }) => {
  onText('### Why us?\nI like data.');
  return Promise.resolve();
};

test('linking an application and saving the text keep an unsaved AI draft', async () => {
  serve([pdfForm]);
  renderSection(oneAnswer);
  await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }));
  const answer = await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.type(answer, ' Mine.');

  await userEvent.selectOptions(screen.getByLabelText('Application of 지원서.pdf'), '5');
  await waitFor(() => expect(screen.getByLabelText('Application of 지원서.pdf')).toHaveValue('5'));
  expect(screen.getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('I like data. Mine.');

  // The box shows the stored text, which the server trimmed, and counts as unchanged again.
  const box = screen.getByRole('textbox', { name: /^Text of/ });
  await userEvent.clear(box);
  await userEvent.type(box, 'Fixed text  ');
  await userEvent.click(screen.getByRole('button', { name: 'Save text' }));
  await waitFor(() => expect(box).toHaveValue('Fixed text'));
  await waitFor(() => expect(screen.getByLabelText('Application of 지원서.pdf')).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Save text' })).toBeDisabled();
  expect(screen.getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('I like data. Mine.');
});

test('linking an application does not stop a running draft', async () => {
  serve([pdfForm]);
  let signal: AbortSignal | undefined;
  let finish: () => void = () => undefined;
  renderSection((_prompt, given) => {
    signal = given.signal;
    return new Promise<void>((resolve) => {
      finish = () => {
        given.onText('### Why us?\nLate answer.');
        resolve();
      };
    });
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Draft with AI' }));
  await userEvent.selectOptions(screen.getByLabelText('Application of 지원서.pdf'), '5');
  await waitFor(() => expect(screen.getByLabelText('Application of 지원서.pdf')).toHaveValue('5'));
  expect(signal?.aborted).toBe(false);
  finish();
  expect(await screen.findByRole('textbox', { name: /^Why us\?/ })).toHaveValue('Late answer.');
});

test('a failed delete says why and keeps the question open; a 404 counts as deleted', async () => {
  const toastError = vi.spyOn(toast, 'error');
  const toastSuccess = vi.spyOn(toast, 'success');
  serve([pdfForm]);
  renderSection();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete 지원서.pdf' }));
  failDeletes(500, 'Server error');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() =>
    expect(toastError).toHaveBeenCalledWith('Could not delete the form. Server error'),
  );
  expect(screen.getByRole('dialog')).toBeInTheDocument();

  failDeletes(404, 'Not found');
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(toastSuccess).toHaveBeenCalledWith("Deleted '지원서.pdf'");
  expect(toastError).toHaveBeenCalledTimes(1);
});
