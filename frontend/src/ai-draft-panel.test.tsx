import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import { DraftError, type DraftStream } from './ai-draft';
import { AiDraftPanel } from './ai-draft-panel';
import { toast } from './components/ui/sonner';
import type { SavedResumeDraftBlock } from './resume-draft-data';
import { failDeletes } from './test/delete-failure';
import { must } from './test/must';
import { TestQueryProvider } from './test/query';

// The form text and the answers here are made up for the test.

afterEach(() => {
  vi.unstubAllGlobals();
});

const formText = '1. Why us?\n2. Biggest project?';

const goodStream: DraftStream = (_prompt, { onText, onTool }) => {
  onTool('list_projects');
  onText('### Why us?\nI like data.\n');
  onText('### Biggest project?\nSettlement batch.');
  return Promise.resolve();
};

const saved = (question: string, answer: string, aiWritten = true): SavedResumeDraftBlock => ({
  question,
  answer,
  aiWritten,
  updatedAt: '2026-11-29T03:00:00Z',
});

/** A fake API holding the saved draft of form 4. */
function serve(initial: SavedResumeDraftBlock[] = []) {
  let blocks = [...initial];
  const calls: { method: string; body?: string | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, body: init?.body as string | undefined });
      if (String(input) !== '/api/application-forms/4/draft') {
        return Promise.resolve(new Response('{}', { status: 500 }));
      }
      if (method === 'PUT') {
        const sent = JSON.parse(String(init?.body)) as { blocks: SavedResumeDraftBlock[] };
        blocks = sent.blocks.map((b) => ({ ...b, updatedAt: '2026-11-29T04:00:00Z' }));
      }
      if (method === 'DELETE') {
        blocks = [];
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(new Response(JSON.stringify({ blocks })));
    }),
  );
  return calls;
}

const renderPanel = (stream?: DraftStream, text = formText) =>
  render(
    <TestQueryProvider>
      <AiDraftPanel formId={4} formText={text} stream={stream} />
    </TestQueryProvider>,
  );

test('the button streams a draft into editable answers with the AI notice', async () => {
  serve();
  const stream = vi.fn(goodStream);
  renderPanel(stream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  const draft = await screen.findByRole('article', { name: 'AI draft' });
  expect(within(draft).getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('I like data.');
  expect(within(draft).getByRole('textbox', { name: /^Biggest project\?/ })).toHaveValue(
    'Settlement batch.',
  );
  expect(draft).toHaveTextContent('AI wrote this draft');
  expect(draft).toHaveTextContent('Check every statement');
  expect(draft).toHaveTextContent('It is not saved yet.');
  expect(stream.mock.calls[0]?.[0]).toContain('1. Why us?');
});

test('a thinking indicator shows until the first words arrive, then the draft streams in', async () => {
  serve();
  let send: (text: string) => void = () => undefined;
  let release: () => void = () => undefined;
  const stream: DraftStream = (_prompt, { onText }) =>
    new Promise((resolve) => {
      send = onText;
      release = resolve;
    });
  renderPanel(stream);
  // The same element from before the run, so its changes are announced (#539).
  const region = must(screen.getAllByRole('status')[0]);
  expect(region).toBeEmptyDOMElement();
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByText('Thinking…')).toBeInTheDocument();
  expect(region).toHaveTextContent('Writing the draft…');
  act(() => send('### Why us?\nI like'));
  expect(await screen.findByText(/^I like/)).toBeInTheDocument();
  expect(screen.queryByText('Thinking…')).not.toBeInTheDocument();
  expect(region).toHaveTextContent(/^Writing the draft…$/);
  release();
  await waitFor(() => expect(region).toHaveTextContent('The draft is ready to edit below.'));
});

test('Stop ends the stream and keeps the text received so far as an editable draft', async () => {
  serve();
  const stream: DraftStream = (_prompt, { onText, signal }) =>
    new Promise((_resolve, reject) => {
      onText('### Why us?\nI like data.');
      signal.addEventListener('abort', () => reject(new DraftError('The request was cancelled')));
    });
  renderPanel(stream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Stop' }));
  expect(await screen.findByRole('textbox', { name: /^Why us\?/ })).toHaveValue('I like data.');
  expect(screen.getByText(/Stopped\. The text received so far/)).toBeInTheDocument();
  expect(screen.queryByText('The draft is ready to edit below.')).not.toBeInTheDocument();
  expect(screen.queryByText('The request was cancelled')).not.toBeInTheDocument();
});

test('progress shows the tool the AI read', async () => {
  serve();
  let release: () => void = () => undefined;
  const stream: DraftStream = (_prompt, { onTool }) =>
    new Promise((resolve) => {
      onTool('list_careers');
      release = resolve;
    });
  renderPanel(stream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByText('Careers')).toBeInTheDocument();
  expect(screen.getByText('Read from your data:')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
  release();
});

test('a failed answer shows its message and Retry runs it again', async () => {
  serve();
  const stream = vi
    .fn<DraftStream>()
    .mockRejectedValueOnce(new DraftError('Monthly AI limit reached'))
    .mockImplementationOnce(goodStream);
  renderPanel(stream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Monthly AI limit reached');
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('textbox', { name: /^Why us\?/ })).toHaveValue('I like data.');
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument(),
  );
});

test('a cut-off answer keeps the partial draft and says it is incomplete', async () => {
  serve();
  const stream: DraftStream = (_prompt, { onText }) => {
    onText('### Why us?\nI like');
    return Promise.reject(new DraftError('The answer was cut off. Try again.'));
  };
  renderPanel(stream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('cut off');
  expect(screen.getByRole('article', { name: 'AI draft' })).toHaveTextContent(
    'The draft below is incomplete',
  );
});

test('a draft the AI service marks as stopped is incomplete and cannot be saved', async () => {
  const events = [
    { type: 'text', delta: '### Why us?\nI like' },
    { type: 'done', conversationId: 'c', stopped: 'max_tokens' },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input) === '/api/ai-draft'
          ? new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''))
          : Response.json({ blocks: [] }),
      ),
    ),
  );
  renderPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('cut off');
  const draft = screen.getByRole('article', { name: 'AI draft' });
  expect(draft).toHaveTextContent('The draft below is incomplete');
  expect(draft).toHaveTextContent('I like');
  expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();
});

test('an empty answer is an error, not a finished draft', async () => {
  serve();
  renderPanel(() => Promise.resolve());
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('empty answer');
});

test('without form text the button is disabled and says what to do', () => {
  serve();
  renderPanel(goodStream, '  ');
  expect(screen.getByRole('button', { name: 'Draft with AI' })).toBeDisabled();
  expect(screen.getByText(/Add the form's text first/)).toBeInTheDocument();
});

test('a draft is saved, and a saved draft shows after a reload with its marker and time', async () => {
  const calls = serve();
  const first = renderPanel(goodStream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  const box = await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.clear(box);
  await userEvent.type(box, 'My edit');
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
  const sent = JSON.parse(calls.find((call) => call.method === 'PUT')?.body ?? '{}') as {
    blocks: { question: string; answer: string; aiWritten: boolean }[];
  };
  expect(sent.blocks).toEqual([
    { question: 'Why us?', answer: 'My edit', aiWritten: true },
    { question: 'Biggest project?', answer: 'Settlement batch.', aiWritten: true },
  ]);
  await waitFor(() => expect(screen.getByText(/^Saved Nov 29, 2026/)).toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  first.unmount();

  // A new page load reads the saved draft from the server.
  renderPanel(goodStream);
  expect(await screen.findByRole('textbox', { name: /^Why us\?/ })).toHaveValue('My edit');
  expect(screen.getAllByText('AI-written')).toHaveLength(2);
});

test('editing a saved answer shows unsaved changes, warns before the tab closes, and saving clears it', async () => {
  const calls = serve([saved('Why us?', 'Old answer')]);
  renderPanel(goodStream);
  const box = await screen.findByRole('textbox', { name: /^Why us\?/ });
  expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await userEvent.type(box, ' more');
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument());
  expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
  const after = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
});

test('a save error is shown and the draft stays editable', async () => {
  serve([saved('Why us?', 'Old answer')]);
  renderPanel(goodStream);
  const box = await screen.findByRole('textbox', { name: /^Why us\?/ });
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'Answer is too long' }), { status: 400 }),
      ),
    ),
  );
  await userEvent.type(box, 'x');
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('Answer is too long')).toBeInTheDocument();
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
});

/** A revise stream that answers with `text`. */
const reviseWith =
  (text: string): DraftStream =>
  (_prompt, { onText }) => {
    onText(text);
    return Promise.resolve();
  };

test('a revision shows next to the old text and changes the answer only when accepted', async () => {
  serve([saved('Why us?', 'Old answer', false)]);
  const stream = vi.fn(reviseWith('Shorter answer'));
  renderPanel(stream);
  const box = await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Revise with AI: Why us?' }));
  await userEvent.type(screen.getByLabelText(/Instruction for: Why us\?/), 'shorter');
  await userEvent.click(screen.getByRole('button', { name: 'Revise' }));
  expect(await screen.findByText('Shorter answer')).toBeInTheDocument();
  expect(screen.getByText('Current')).toBeInTheDocument();
  expect(screen.getByText('Revised')).toBeInTheDocument();
  expect(stream.mock.calls[0]?.[0]).toContain('Instruction: shorter');
  expect(stream.mock.calls[0]?.[0]).toContain('Old answer');
  // Not accepted yet: the answer is unchanged.
  expect(box).toHaveValue('Old answer');

  await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
  expect(screen.getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('Shorter answer');
  expect(screen.getByText('AI-written')).toBeInTheDocument();
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

  // The previous text comes back with Undo.
  await userEvent.click(screen.getByRole('button', { name: 'Undo the last revision' }));
  expect(screen.getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('Old answer');
});

test('a discarded revision leaves the answer as it was', async () => {
  serve([saved('Why us?', 'Old answer')]);
  renderPanel(reviseWith('Another text'));
  await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Revise with AI: Why us?' }));
  await userEvent.type(screen.getByLabelText(/Instruction for/), 'add Redis');
  await userEvent.click(screen.getByRole('button', { name: 'Revise' }));
  await screen.findByText('Another text');
  await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.queryByText('Another text')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('Old answer');
  expect(screen.queryByRole('button', { name: 'Undo the last revision' })).not.toBeInTheDocument();
});

test('a failed revision shows the message and Retry', async () => {
  serve([saved('Why us?', 'Old answer')]);
  const stream = vi
    .fn<DraftStream>()
    .mockRejectedValueOnce(new DraftError('Monthly AI limit reached'))
    .mockImplementationOnce(reviseWith('Fixed'));
  renderPanel(stream);
  await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Revise with AI: Why us?' }));
  await userEvent.type(screen.getByLabelText(/Instruction for/), 'shorter');
  await userEvent.click(screen.getByRole('button', { name: 'Revise' }));
  expect(await screen.findByText('Monthly AI limit reached')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Fixed')).toBeInTheDocument();
});

test('a saved draft can be deleted', async () => {
  const calls = serve([saved('Why us?', 'Old answer')]);
  renderPanel(goodStream);
  await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Delete saved draft' }));
  expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() =>
    expect(screen.queryByRole('textbox', { name: /^Why us\?/ })).not.toBeInTheDocument(),
  );
  expect(calls.some((call) => call.method === 'DELETE')).toBe(true);
});

test('Regenerate asks for a fresh answer and changes nothing until Accept', async () => {
  serve([saved('Why us?', 'Old answer', false)]);
  const stream = vi.fn(reviseWith('Fresh answer'));
  renderPanel(stream);
  const box = await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Regenerate answer: Why us?' }));
  expect(await screen.findByText('Fresh answer')).toBeInTheDocument();
  expect(stream.mock.calls[0]?.[0]).toContain('Write this answer again from scratch');
  expect(box).toHaveValue('Old answer');
  await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
  expect(screen.getByRole('textbox', { name: /^Why us\?/ })).toHaveValue('Fresh answer');
});

test('Retry after a failed Regenerate asks for the fresh answer again', async () => {
  serve([saved('Why us?', 'Old answer', false)]);
  const stream = vi
    .fn<DraftStream>()
    .mockRejectedValueOnce(new DraftError('The AI service is busy'))
    .mockImplementationOnce(reviseWith('Fresh answer'));
  renderPanel(stream);
  await userEvent.click(await screen.findByRole('button', { name: 'Regenerate answer: Why us?' }));
  expect(await screen.findByText('The AI service is busy')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Fresh answer')).toBeInTheDocument();
  expect(stream).toHaveBeenCalledTimes(2);
  expect(stream.mock.calls[1]?.[0]).toBe(stream.mock.calls[0]?.[0]);
});

test('feedback on an AI-written answer is saved with the draft and shown after a reload', async () => {
  const calls = serve([saved('Why us?', 'Answer', true)]);
  const first = renderPanel(goodStream);
  await userEvent.click(await screen.findByRole('button', { name: 'Useful: Why us?' }));
  expect(screen.getByRole('button', { name: 'Useful: Why us?' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
  const sent = JSON.parse(calls.find((call) => call.method === 'PUT')?.body ?? '{}') as {
    blocks: object[];
  };
  expect(sent.blocks).toEqual([
    { question: 'Why us?', answer: 'Answer', aiWritten: true, feedback: 'useful' },
  ]);
  first.unmount();
  renderPanel(goodStream);
  expect(await screen.findByRole('button', { name: 'Useful: Why us?' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

/** A stream the test ends by hand: `send` adds text and `fail` breaks it. */
function manualStream() {
  let handlers: Parameters<DraftStream>[1] | undefined;
  let reject: (error: Error) => void = () => undefined;
  const stream = vi.fn<DraftStream>((_prompt, given) => {
    handlers = given;
    return new Promise<void>((_done, broken) => {
      reject = broken;
    });
  });
  return {
    stream,
    send: (text: string) => act(() => handlers?.onText(text)),
    fail: (error: Error) => act(() => reject(error)),
  };
}

const whyUs = () => screen.getByRole('textbox', { name: /^Why us\?/ });

test('Draft again asks before it replaces unsaved text, and Keep editing starts no run', async () => {
  serve();
  const stream = vi.fn(goodStream);
  renderPanel(stream);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  await userEvent.type(await screen.findByRole('textbox', { name: /^Why us\?/ }), ' Mine.');
  await userEvent.click(screen.getByRole('button', { name: 'Draft again' }));
  expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(whyUs()).toHaveValue('I like data. Mine.');
  expect(stream).toHaveBeenCalledTimes(1);

  await userEvent.click(screen.getByRole('button', { name: 'Draft again' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(whyUs()).toHaveValue('I like data.'));
  expect(stream).toHaveBeenCalledTimes(2);
});

test('a saved draft without changes is drafted again without a question', async () => {
  serve([saved('Why us?', 'Old answer')]);
  renderPanel(goodStream);
  await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  await waitFor(() => expect(whyUs()).toHaveValue('I like data.'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a failed new run brings the edited text back, still unsaved', async () => {
  serve([saved('Why us?', 'Old answer')]);
  const run = manualStream();
  renderPanel(run.stream);
  await userEvent.type(await screen.findByRole('textbox', { name: /^Why us\?/ }), ' edited');
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  run.send('### Why us?\nHalf');
  // The old text is out of the way, not gone: closing the tab still warns.
  expect(screen.queryByRole('textbox', { name: /^Why us\?/ })).not.toBeInTheDocument();
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  run.fail(new DraftError('Monthly AI limit reached'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Monthly AI limit reached');
  expect(whyUs()).toHaveValue('Old answer edited');
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

  // Retry replaces the text too, so it asks as well.
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
});

test('Undo asks first when the accepted revision was edited by hand', async () => {
  serve([saved('Why us?', 'Old answer')]);
  renderPanel(reviseWith('Fresh answer'));
  await screen.findByRole('textbox', { name: /^Why us\?/ });
  await userEvent.click(screen.getByRole('button', { name: 'Regenerate answer: Why us?' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
  await userEvent.type(whyUs(), ' mine');
  await userEvent.click(screen.getByRole('button', { name: 'Undo the last revision' }));
  expect(await screen.findByRole('dialog', { name: 'Discard your edits?' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(whyUs()).toHaveValue('Fresh answer mine');
  await userEvent.click(screen.getByRole('button', { name: 'Undo the last revision' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(whyUs()).toHaveValue('Old answer'));
});

test('a failed delete says why and keeps the question open; a 404 counts as deleted', async () => {
  const toastError = vi.spyOn(toast, 'error');
  const toastSuccess = vi.spyOn(toast, 'success');
  serve([saved('Why us?', 'Old answer')]);
  renderPanel(goodStream);
  await userEvent.click(await screen.findByRole('button', { name: 'Delete saved draft' }));
  failDeletes(500, 'Server error');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() =>
    expect(toastError).toHaveBeenCalledWith('Could not delete the draft. Server error'),
  );
  expect(screen.getByRole('dialog')).toBeInTheDocument();

  failDeletes(404, 'Not found');
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(toastSuccess).toHaveBeenCalledWith("Deleted 'Saved AI draft'");
  expect(toastError).toHaveBeenCalledTimes(1);
});
