import type { Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { HttpError, parseId } from '../standard/http.js';
import { extractTheme, repairTheme, type ThemeTokens, themeTokensSchema } from '../theme-tokens.js';
import {
  readWebPage,
  type WebPageDeps,
  WebPageError,
  type WebPageErrorCode,
  type WebPageResult,
} from '../web-page.js';
import { objectBodyError, optionalLink } from './shared.js';

// Company themes (#464): tokens taken from a company homepage, kept and edited here. Whatever is saved is repaired to
// WCAG AA first, so a stored theme always meets the contrast rule of docs/decisions/0004-company-themes.md.
const noteList = z
  .array(
    z
      .string({ error: 'Each note must be text' })
      .trim()
      .min(1)
      .max(300, 'A note must be at most 300 characters'),
    {
      error: 'Send the notes (sourceNotes) as an array',
    },
  )
  .max(20, 'At most 20 notes')
  .default([]);

const homepageUrl = optionalLink('Homepage URL')
  .refine((value) => value !== null, 'Homepage URL is required')
  .transform((value) => value ?? '');

export const companyThemeInput = z.object(
  {
    homepageUrl,
    applicationId: z
      .int({ error: 'Invalid application ID' })
      .min(1, 'Invalid application ID')
      .max(999_999_999_999_999, 'Invalid application ID')
      .nullable()
      .default(null),
    tokens: themeTokensSchema,
    sourceNotes: noteList,
  },
  objectBodyError,
);

const adjustmentOutput = z.object({
  mode: z.enum(['light', 'dark']),
  token: z.string(),
  from: z.string(),
  to: z.string(),
});
const themeOutput = z.object({
  id: z.int(),
  applicationId: z.int().nullable(),
  homepageUrl: z.string(),
  tokens: themeTokensSchema,
  // The tokens as first read from the homepage; null for a theme made by hand. The editor resets to them.
  extractedTokens: themeTokensSchema.nullable(),
  sourceNotes: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const companyThemeResponse = z.object({
  companyTheme: themeOutput,
  adjustments: z.array(adjustmentOutput),
});
export const companyThemeExtractInput = z.object(
  { homepageUrl, applicationId: companyThemeInput.shape.applicationId },
  objectBodyError,
);
export const companyThemeExtractResponse = z.object({
  companyTheme: themeOutput.nullable(),
  adjustments: z.array(adjustmentOutput),
  notes: z.array(z.string()),
});
export const companyThemeReadResponse = z.object({ companyTheme: themeOutput });
export const companyThemeListResponse = z.object({ companyThemes: z.array(themeOutput) });

const columns = `id, application_id AS "applicationId", homepage_url AS "homepageUrl", tokens::jsonb AS tokens,
  extracted_tokens::jsonb AS "extractedTokens",
  source_notes AS "sourceNotes", created_at AS "createdAt", updated_at AS "updatedAt"`;

const notFound = () => new HttpError(404, 'Company theme not found');

function repaired(tokens: ThemeTokens) {
  return repairTheme(tokens);
}

// A theme that points at a missing application is refused with a message instead of a database error.
function linkError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23503') {
    throw new HttpError(404, 'Application not found');
  }
  throw error;
}

// The same mapping as POST /api/web-page/read (routes/web-page.ts, #458).
const readStatus: Record<WebPageErrorCode, number> = {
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

export function registerCompanyThemeRoutes(
  app: Express,
  pool: Pool,
  options: { deps?: WebPageDeps | undefined; readsPerMinute?: number | undefined } = {},
) {
  // Each extraction opens connections to another site, so it has its own, lower limit like the page reader.
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: options.readsPerMinute ?? 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many page reads. Try again in a minute.' },
  });

  app.get('/api/company-themes', async (req, res) => {
    const applicationId =
      typeof req.query['applicationId'] === 'string'
        ? parseId(req.query['applicationId'], 'application')
        : null;
    const { rows } = await pool.query(
      `SELECT ${columns} FROM company_themes
       WHERE $1::bigint IS NULL OR application_id = $1 ORDER BY id DESC`,
      [applicationId],
    );
    res.json({ companyThemes: rows });
  });

  // Reads the homepage (never its text or images into the theme), takes the tokens and saves the theme. A page with no
  // usable colour saves nothing and answers with `companyTheme: null` and the reason in `notes`.
  app.post('/api/company-themes/extract', limiter, async (req, res) => {
    const input = companyThemeExtractInput.parse(req.body);
    if (input.applicationId !== null) {
      const { rowCount } = await pool.query('SELECT 1 FROM applications WHERE id = $1', [
        input.applicationId,
      ]);
      if (rowCount === 0) throw new HttpError(404, 'Application not found');
    }
    let page: WebPageResult;
    try {
      page = await readWebPage(input.homepageUrl, 'homepage', options.deps);
    } catch (error) {
      if (error instanceof WebPageError) throw new HttpError(readStatus[error.code], error.message);
      throw error;
    }
    const found = extractTheme({
      html: '',
      css: [...(page.stylesheets ?? []).map((sheet) => sheet.css), ...(page.inlineStyles ?? [])],
      themeColor: page.themeColor,
    });
    if (found.tokens === null) {
      res.json({ companyTheme: null, adjustments: [], notes: found.notes });
      return;
    }
    const { rows } = await pool
      .query(
        `INSERT INTO company_themes (application_id, homepage_url, tokens, extracted_tokens, source_notes)
         VALUES ($1, $2, $3, $3, $4) RETURNING ${columns}`,
        [input.applicationId, input.homepageUrl, JSON.stringify(found.tokens), found.notes],
      )
      .catch(linkError);
    res.json({ companyTheme: rows[0], adjustments: found.adjustments, notes: found.notes });
  });

  app.get('/api/company-themes/:id', async (req, res) => {
    const id = parseId(req.params.id, 'company theme');
    const { rows } = await pool.query(`SELECT ${columns} FROM company_themes WHERE id = $1`, [id]);
    if (rows.length === 0) throw notFound();
    res.json({ companyTheme: rows[0] });
  });

  app.post('/api/company-themes', async (req, res) => {
    const input = companyThemeInput.parse(req.body);
    const { tokens, adjustments } = repaired(input.tokens);
    const { rows } = await pool
      .query(
        `INSERT INTO company_themes (application_id, homepage_url, tokens, source_notes)
         VALUES ($1, $2, $3, $4) RETURNING ${columns}`,
        [input.applicationId, input.homepageUrl, JSON.stringify(tokens), input.sourceNotes],
      )
      .catch(linkError);
    res.status(201).json({ companyTheme: rows[0], adjustments });
  });

  app.put('/api/company-themes/:id', async (req, res) => {
    const id = parseId(req.params.id, 'company theme');
    const input = companyThemeInput.parse(req.body);
    const { tokens, adjustments } = repaired(input.tokens);
    const { rows } = await pool
      .query(
        `UPDATE company_themes
         SET application_id = $2, homepage_url = $3, tokens = $4, source_notes = $5, updated_at = now()
         WHERE id = $1 RETURNING ${columns}`,
        [id, input.applicationId, input.homepageUrl, JSON.stringify(tokens), input.sourceNotes],
      )
      .catch(linkError);
    if (rows.length === 0) throw notFound();
    res.json({ companyTheme: rows[0], adjustments });
  });

  app.delete('/api/company-themes/:id', async (req, res) => {
    const id = parseId(req.params.id, 'company theme');
    const { rowCount } = await pool.query('DELETE FROM company_themes WHERE id = $1', [id]);
    if (rowCount === 0) throw notFound();
    res.status(204).end();
  });
}
