import { z } from 'zod/v4';

import type { AiService } from './routes/ai-draft.js';
import { HttpError } from './standard/http.js';
import { actingUser } from './user-scope.js';

// Asking the AI service (shared-ai, service-token chat) for one whole answer instead of a relayed stream (#459).
// The token stays on the server and never appears in an error message.

const TIMEOUT_MS = 120_000;
const MAX_ANSWER_CHARS = 200_000;
const cutOff = 'The AI answer was cut off. Try again.';

/** The text of one chat answer: every `text` event of the event stream joined in order. */
export async function askAi(service: AiService | undefined, prompt: string, page: string) {
  if (!service) throw new HttpError(503, 'The AI service is not connected yet');
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, TIMEOUT_MS);
  try {
    let upstream: Response;
    try {
      upstream = await (service.fetch ?? ((url, init) => fetch(url, init)))(
        `${service.baseUrl.replace(/\/+$/, '')}/api/service/chat`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${service.token}`,
            'content-type': 'application/json',
            accept: 'text/event-stream',
          },
          body: JSON.stringify({
            messages: [{ role: 'user', content: prompt }],
            context: { app: 'dev-career-portfolio', page },
            ...actingUser(),
          }),
          signal: controller.signal,
        },
      );
    } catch {
      throw new HttpError(502, 'The AI service could not be reached');
    }
    if (upstream.status === 429) {
      throw new HttpError(429, 'The AI service is busy. Try again in a minute.');
    }
    if (upstream.status === 401)
      throw new HttpError(502, 'The AI service refused the service token');
    if (!upstream.ok || !upstream.body) {
      throw new HttpError(
        502,
        `The AI service answered with an error (${String(upstream.status)})`,
      );
    }
    const decoder = new TextDecoder();
    const reader = upstream.body.getReader();
    let buffer = '';
    let answer = '';
    let done = false;
    const take = (line: string) => {
      if (!line.startsWith('data:')) return;
      let event: unknown;
      try {
        event = JSON.parse(line.slice(5).trim());
      } catch {
        return;
      }
      const parsed = z
        .object({
          type: z.string(),
          delta: z.string().optional(),
          stopped: z.string().optional().catch(undefined),
          message: z.string().optional().catch(undefined),
        })
        .safeParse(event);
      if (!parsed.success) return;
      // The usage limit is used up: trying again at once cannot help, so its own message is shown (#520).
      if (parsed.data.type === 'limit')
        throw new HttpError(429, parsed.data.message ?? 'The AI usage limit is reached');
      if (parsed.data.type === 'error')
        throw new HttpError(502, 'The AI service reported an error');
      // `stopped` (max_tokens or refusal) means the AI did not finish: the lists would miss items (#566).
      if (parsed.data.type === 'done') {
        if (parsed.data.stopped)
          throw new HttpError(502, 'The AI did not finish its answer. Try again.');
        done = true;
      }
      if (parsed.data.type === 'text' && parsed.data.delta) answer += parsed.data.delta;
    };
    try {
      for (;;) {
        const { done: closed, value } = await reader.read();
        if (closed) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(take);
        if (answer.length > MAX_ANSWER_CHARS) break;
      }
      take(buffer);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, cutOff);
    }
    // A stream that closes without `done` was cut off (a restart, a proxy timeout): the text may be incomplete.
    if (!done) throw new HttpError(502, cutOff);
    return answer;
  } finally {
    clearTimeout(timer);
  }
}

/** The first JSON object in an answer, also when the AI wrapped it in a code fence or a sentence. */
export function jsonFromAnswer(answer: string): unknown {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(answer.slice(start, end + 1));
  } catch {
    return undefined;
  }
}
