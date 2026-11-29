import { aiOrigin, ChatError, streamChat } from './lib/ai-chat';
import { AI_SHELL } from './lib/ai-config';
import { ROOT_DOMAIN } from './lib/auth-config';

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

/** Streams through shared-ai with the shared session cookie, the way the AI shell does (needs the deployed domain). */
export function chatDraftStream(origin: string): DraftStream {
  return async (prompt, { onText, onTool, signal }) => {
    let failure: string | undefined;
    try {
      await streamChat({
        origin,
        message: prompt,
        context: { app: 'dev-career-portfolio', page: 'resume' },
        signal,
        onEvent: (event) => {
          if (event.type === 'text') onText(event.delta);
          else if (event.type === 'tool_call') onTool(event.tool);
          else if (event.type === 'limit' || event.type === 'error') failure = event.message;
        },
      });
    } catch (error) {
      if (error instanceof ChatError) throw new DraftError(error.message);
      throw error;
    }
    if (failure !== undefined) throw new DraftError(failure);
  };
}

/** The stream for this address, or undefined where there is no AI service (local, IP and foreign hosts). */
export function defaultDraftStream(): DraftStream | undefined {
  const origin = AI_SHELL ? aiOrigin(window.location, ROOT_DOMAIN) : null;
  return origin ? chatDraftStream(origin) : undefined;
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
