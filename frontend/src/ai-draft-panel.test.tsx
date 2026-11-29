import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { DraftError, type DraftStream } from './ai-draft';
import { AiDraftPanel } from './ai-draft-panel';

// The form text and the answers here are made up for the test.

const formText = '1. Why us?\n2. Biggest project?';

const goodStream: DraftStream = (_prompt, { onText, onTool }) => {
  onTool('list_projects');
  onText('### Why us?\nI like data.\n');
  onText('### Biggest project?\nSettlement batch.');
  return Promise.resolve();
};

test('the button streams a draft with one block per question and the AI notice', async () => {
  const stream = vi.fn(goodStream);
  render(<AiDraftPanel formText={formText} stream={stream} />);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  const draft = await screen.findByRole('article', { name: 'AI draft' });
  expect(draft).toHaveTextContent('Why us?');
  expect(draft).toHaveTextContent('I like data.');
  expect(draft).toHaveTextContent('Biggest project?');
  expect(draft).toHaveTextContent('Settlement batch.');
  expect(draft).toHaveTextContent('AI wrote this draft');
  expect(draft).toHaveTextContent('Check every statement');
  expect(draft).toHaveTextContent('not saved yet');
  expect(stream.mock.calls[0]?.[0]).toContain('1. Why us?');
  expect(screen.getByRole('button', { name: 'Draft again' })).toBeInTheDocument();
});

test('progress shows the tool the AI read', async () => {
  let release: () => void = () => undefined;
  const stream: DraftStream = (_prompt, { onTool }) =>
    new Promise((resolve) => {
      onTool('list_careers');
      release = resolve;
    });
  render(<AiDraftPanel formText={formText} stream={stream} />);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByText(/Read your data \(list_careers\)/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
  release();
});

test('a failed answer shows its message and Retry runs it again', async () => {
  const stream = vi
    .fn<DraftStream>()
    .mockRejectedValueOnce(new DraftError('Monthly AI limit reached'))
    .mockImplementationOnce(goodStream);
  render(<AiDraftPanel formText={formText} stream={stream} />);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Monthly AI limit reached');
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('article', { name: 'AI draft' })).toHaveTextContent(
    'I like data.',
  );
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument(),
  );
});

test('a cut-off answer keeps the partial draft and says it is incomplete', async () => {
  const stream: DraftStream = (_prompt, { onText }) => {
    onText('### Why us?\nI like');
    return Promise.reject(new DraftError('The answer was cut off. Try again.'));
  };
  render(<AiDraftPanel formText={formText} stream={stream} />);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('cut off');
  expect(screen.getByRole('article', { name: 'AI draft' })).toHaveTextContent(
    'The draft below is incomplete',
  );
});

test('an empty answer is an error, not a finished draft', async () => {
  render(<AiDraftPanel formText={formText} stream={() => Promise.resolve()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Draft with AI' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('empty answer');
});

test('without form text the button is disabled, and without an AI service it says so', () => {
  const { rerender } = render(<AiDraftPanel formText="  " stream={goodStream} />);
  expect(screen.getByRole('button', { name: 'Draft with AI' })).toBeDisabled();
  expect(screen.getByText(/Add the form's text first/)).toBeInTheDocument();
  // jsdom's address is localhost, so there is no AI service there.
  rerender(<AiDraftPanel formText={formText} />);
  expect(screen.getByRole('button', { name: 'Draft with AI' })).toBeDisabled();
  expect(screen.getByText(/available on the deployed site only/)).toBeInTheDocument();
});
