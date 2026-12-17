import type { Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod/v4';

import { HttpError } from '../standard/http.js';
import { readWebPage, type WebPageDeps, WebPageError, type WebPageErrorCode } from '../web-page.js';
import { objectBodyError } from './shared.js';

// Reading a public web page for a posting or a company homepage (#458). The guards are in ../web-page.ts.

export const webPageReadInput = z.object(
  {
    url: z
      .string({ error: 'Web address is required' })
      .trim()
      .min(1, 'Web address is required')
      .max(2000, 'Web address must be at most 2000 characters'),
    kind: z.enum(['posting', 'homepage'], { error: 'Kind must be posting or homepage' }),
  },
  objectBodyError,
);

export const webPageReadResponse = z.object({
  url: z.string(),
  title: z.string(),
  text: z.string(),
  needsPastedText: z.boolean(),
  themeColor: z.string().optional(),
  stylesheets: z
    .array(z.object({ url: z.string(), css: z.string() }))
    .max(10)
    .optional(),
  inlineStyles: z.array(z.string()).max(10).optional(),
});

const STATUS: Record<WebPageErrorCode, number> = {
  invalid_url: 400,
  blocked_address: 400,
  unresolved: 422,
  timeout: 504,
  too_large: 422,
  not_html: 422,
  refused: 422,
  too_many_redirects: 422,
  unreachable: 502,
};

export function registerWebPageRoutes(
  app: Express,
  options: { deps?: WebPageDeps | undefined; readsPerMinute?: number | undefined } = {},
) {
  // Each read opens connections to other sites, so it has its own, much lower limit on top of the API limit.
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: options.readsPerMinute ?? 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many page reads. Try again in a minute.' },
  });
  app.post('/api/web-page/read', limiter, async (req, res) => {
    const { url, kind } = webPageReadInput.parse(req.body);
    try {
      res.json(await readWebPage(url, kind, options.deps));
    } catch (error) {
      if (error instanceof WebPageError) throw new HttpError(STATUS[error.code], error.message);
      throw error;
    }
  });
}
