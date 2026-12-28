import type { Express } from 'express';
import { z } from 'zod/v4';

import { HttpError } from '../standard/http.js';
import { actingUser } from '../user-scope.js';
import { objectBodyError } from './shared.js';

// Drafting answers to an application form with the AI (#303). The browser sends the prompt here; this route calls
// shared-ai's service-token chat (`POST /api/service/chat`, read tools only, shared-ai#53) and relays its event stream.
// The token stays on the server: it is never sent to the browser, logged, or put in an error message.

export const aiDraftInput = z.object(
  {
    prompt: z
      .string({ error: 'Prompt is required' })
      .trim()
      .min(1, 'Prompt is required')
      .max(60_000, 'Prompt must be at most 60000 characters'),
  },
  objectBodyError,
);

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type AiService = { baseUrl: string; token: string; fetch?: Fetch };

/** The service from the environment, or undefined (the route then says the AI is not connected). */
export function aiServiceFromEnv(env: NodeJS.ProcessEnv): AiService | undefined {
  const baseUrl = env['AI_SERVICE_URL']?.trim();
  const token = env['AI_SERVICE_TOKEN']?.trim();
  return baseUrl && token ? { baseUrl, token } : undefined;
}

// A draft can take a while (the AI reads the stored data first), so it gets a longer limit than a normal call.
const UPSTREAM_TIMEOUT_MS = 120_000;

export function registerAiDraftRoutes(app: Express, service: AiService | undefined) {
  app.post('/api/ai-draft', async (req, res) => {
    const { prompt } = aiDraftInput.parse(req.body);
    if (!service) throw new HttpError(503, 'The AI service is not connected yet');

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, UPSTREAM_TIMEOUT_MS);
    // The browser pressed Stop or left: stop paying for the answer too.
    res.on('close', () => {
      if (!res.writableFinished) controller.abort();
    });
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
              context: { app: 'dev-career-portfolio', page: '/resume' },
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
      if (upstream.status === 401) {
        throw new HttpError(502, 'The AI service refused the service token');
      }
      if (!upstream.ok || !upstream.body) {
        throw new HttpError(
          502,
          `The AI service answered with an error (${String(upstream.status)})`,
        );
      }

      res.status(200);
      res.setHeader('content-type', 'text/event-stream; charset=utf-8');
      res.setHeader('cache-control', 'no-cache, no-transform');
      // A proxy in front must not hold the stream back until it ends.
      res.setHeader('x-accel-buffering', 'no');
      res.flushHeaders();
      const reader = upstream.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
      } catch {
        // A broken upstream ends the stream without `done`; the browser reports it as cut off.
      }
      res.end();
    } finally {
      clearTimeout(timer);
    }
  });
}
