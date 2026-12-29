import { type ChatEvent, parseEventBlock } from './lib/ai-chat';

// Drafting answers to an application form with the AI (#303): the prompt, the split of the answer into one block per
// question, and the stream source. The screen is in ai-draft-panel.tsx and takes any DraftStream, so a test passes a
// stub and the transport can change without touching the screen.

export type DraftBlock = { question: string; answer: string };

/** A failed, cut-off or rate-limited answer: `message` is shown as it is. */
export class DraftError extends Error {}

export type DraftStream = (
  prompt: string,
  handlers: {
    onText: (delta: string) => void;
    onTool: (tool: string) => void;
    signal: AbortSignal;
  },
) => Promise<void>;

/**
 * Why shared-ai says the AI did not finish (shared-ai#108): `stopped` on the `done` event, for example `max_tokens` or
 * `refusal`. Undefined for a finished answer. The shared ChatEvent type does not have the field yet.
 */
function unfinishedMessage(event: ChatEvent): string | undefined {
  const { stopped } = event as { stopped?: unknown };
  if (typeof stopped !== 'string' || stopped === '') return undefined;
  return stopped === 'refusal'
    ? 'The AI declined to finish this answer. Try again.'
    : 'The answer was cut off. Try again.';
}

const questionMark = '### ';

/** The instruction for one form: read the stored data first, then answer each question under its own heading. */
export function buildDraftPrompt(formText: string): string {
  return [
    'Below is the text of a job application form. Write a draft answer for every question or item in it, in the language the form uses.',
    'First read my stored data with the Dev Career Portfolio tools list_careers, list_educations, list_projects, list_certifications and list_skills. Use only facts from that data; if the data does not cover a question, say what is missing instead of inventing it. Respect any character limit the form states.',
    `Format: for each question write a line that starts with "${questionMark}" followed by the question text, then the answer on the lines below. Write nothing before the first heading.`,
    '',
    'Form text:',
    '"""',
    formText.trim(),
    '"""',
  ].join('\n');
}

/** One block per `### ` heading. Text before the first heading is dropped; a text with no heading is one block. */
export function splitDraft(text: string): DraftBlock[] {
  const blocks: DraftBlock[] = [];
  let current: { question: string; lines: string[] } | undefined;
  const preface: string[] = [];
  const close = () => {
    if (current)
      blocks.push({ question: current.question, answer: current.lines.join('\n').trim() });
  };
  for (const line of text.split('\n')) {
    if (line.startsWith(questionMark)) {
      close();
      current = {
        question: line
          .slice(questionMark.length)
          .replace(/^Question:\s*/i, '')
          .trim(),
        lines: [],
      };
    } else if (current) {
      current.lines.push(line);
    } else {
      preface.push(line);
    }
  }
  close();
  const loose = preface.join('\n').trim();
  return blocks.length === 0 && loose ? [{ question: '', answer: loose }] : blocks;
}

/**
 * Streams through this app's own backend (`POST /api/ai-draft`), which calls shared-ai with a service token the browser
 * never sees (#303). The backend relays shared-ai's event stream unchanged: every event is one JSON object.
 */
export function serviceDraftStream(url = '/api/ai-draft'): DraftStream {
  return async (prompt, { onText, onTool, signal }) => {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({ prompt }),
        signal,
      });
    } catch {
      if (signal.aborted) throw new DraftError('The request was cancelled');
      throw new DraftError('Cannot reach the server');
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
      throw new DraftError(
        typeof body?.error === 'string' ? body.error : 'The AI service did not answer',
      );
    }
    if (!response.body) throw new DraftError('The AI service sent no answer');

    let failure: string | undefined;
    let ended = false;
    const deliver = (event: ChatEvent) => {
      if (event.type === 'text') onText(event.delta);
      else if (event.type === 'tool_call') onTool(event.tool);
      else if (event.type === 'limit' || event.type === 'error') {
        failure = event.message;
        ended = true;
      } else if (event.type === 'done') {
        failure ??= unfinishedMessage(event);
        ended = true;
      }
    };
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let end = buffer.indexOf('\n\n');
        while (end !== -1) {
          const event = parseEventBlock(buffer.slice(0, end));
          buffer = buffer.slice(end + 2);
          if (event) deliver(event);
          end = buffer.indexOf('\n\n');
        }
      }
      const last = parseEventBlock(buffer);
      if (last) deliver(last);
    } catch {
      if (signal.aborted) throw new DraftError('The request was cancelled');
      throw new DraftError('The connection to the AI service was lost');
    }
    if (failure !== undefined) throw new DraftError(failure);
    // A stream that closes without `done` was cut off (a proxy timeout, a restart): it must not look finished.
    if (!ended) throw new DraftError('The answer was cut off. Try again.');
  };
}

/** The stream for this app: the backend decides whether the AI service is connected and says so when it is not. */
export function defaultDraftStream(): DraftStream {
  return serviceDraftStream();
}

/** The instruction for revising one answer. The reply is the new answer text only, so it can replace the old one. */
export function buildRevisePrompt(
  block: { question: string; answer: string },
  instruction: string,
): string {
  return [
    'Revise one answer of a job application draft. You may read my stored data with the Dev Career Portfolio tools (list_careers, list_educations, list_projects, list_certifications, list_skills) if the instruction needs it. Use only facts from that data or from the current answer.',
    `Reply with the revised answer text only: no heading, no quotes, no explanation. Keep the language of the current answer.`,
    '',
    `Question: ${block.question}`,
    'Current answer:',
    '"""',
    block.answer.trim(),
    '"""',
    `Instruction: ${instruction.trim()}`,
  ].join('\n');
}
