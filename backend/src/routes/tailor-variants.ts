import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { HttpError, parseId } from '../standard/http.js';
import { objectBodyError } from './shared.js';

// Tailored resume variants of an application (#460). The AI streams the Markdown through /api/ai-draft; the browser
// saves what the owner keeps here, with the coverage report. Several versions per application, newest first. The
// Home resume is the base and is never written by these routes.

const maxCoverage = 100;

const coverageItem = z.object(
  {
    item: z
      .string({ error: 'Coverage item text is required' })
      .trim()
      .min(1, 'Coverage item text is required')
      .max(500, 'Coverage item text must be at most 500 characters'),
    list: z.enum(['requirements', 'preferred'], {
      error: 'Coverage list must be requirements or preferred',
    }),
    status: z.enum(['covered', 'partly', 'not'], {
      error: 'Coverage status must be covered, partly or not',
    }),
    evidence: z
      .string({ error: 'Coverage evidence must be text' })
      .trim()
      .max(500, 'Coverage evidence must be at most 500 characters')
      .nullish(),
    projectId: z
      .int({ error: 'Coverage project must be a project ID' })
      .min(1, 'Coverage project must be a project ID')
      .nullish(),
  },
  { error: 'Every coverage item must be an object' },
);

export const resumeVariantInput = z.object(
  {
    body: z
      .string({ error: 'Resume text is required' })
      .trim()
      .min(1, 'Resume text is required')
      .max(50_000, 'Resume text must be at most 50000 characters'),
    coverage: z
      .array(coverageItem, { error: 'Send the coverage report (coverage) as an array' })
      .max(maxCoverage, `The coverage report can have at most ${String(maxCoverage)} items`),
  },
  objectBodyError,
);

const variantShape = z.object({
  id: z.number(),
  body: z.string(),
  coverage: z.array(coverageItem).max(maxCoverage),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const resumeVariantResponse = z.object({ variant: variantShape });
export const resumeVariantListResponse = z.object({ variants: z.array(variantShape).max(200) });

const columns = `id, body, coverage::jsonb AS coverage, created_at AS "createdAt", updated_at AS "updatedAt"`;
const maxVariants = 200;

type Db = Pick<Pool, 'query'>;
type Input = z.output<typeof resumeVariantInput>;

/** The stored form of a coverage item: a missing or blank evidence and a missing project are null. */
const normalized = (input: Input) =>
  input.coverage.map((c) => ({
    ...c,
    evidence: c.evidence || null,
    projectId: c.projectId ?? null,
  }));

export function registerTailorVariantRoutes(app: Express, pool: Pool) {
  async function applicationExists(db: Db, id: number) {
    const { rowCount } = await db.query('SELECT 1 FROM applications WHERE id = $1', [id]);
    if (rowCount === 0) throw new HttpError(404, 'Application not found');
  }

  // A coverage item that points at a project must point at one that exists, and "not covered" has no evidence.
  async function checkCoverage(db: Db, input: Input) {
    const ids = [
      ...new Set(input.coverage.flatMap((c) => (c.projectId == null ? [] : [c.projectId]))),
    ];
    if (ids.length > 0) {
      const { rows } = await db.query<{ id: number }>(
        'SELECT id FROM projects WHERE id = ANY($1::bigint[])',
        [ids],
      );
      const known = new Set(rows.map((row) => Number(row.id)));
      const index = input.coverage.findIndex((c) => c.projectId != null && !known.has(c.projectId));
      if (index >= 0) {
        throw new HttpError(
          400,
          `Coverage item ${String(index + 1)} points to a project that does not exist`,
        );
      }
    }
    const notCovered = input.coverage.findIndex(
      (c) => c.status === 'not' && (c.projectId != null || Boolean(c.evidence)),
    );
    if (notCovered >= 0) {
      throw new HttpError(
        400,
        `Coverage item ${String(notCovered + 1)} is marked not covered, so it cannot have a project or a resume line`,
      );
    }
  }

  app.get('/api/applications/:id/resume-variants', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    await applicationExists(pool, id);
    const { rows } = await pool.query(
      `SELECT ${columns} FROM application_resume_variants WHERE application_id = $1 ORDER BY id DESC LIMIT ${String(maxVariants)}`,
      [id],
    );
    res.json({ variants: rows });
  });

  app.post('/api/applications/:id/resume-variants', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const input = resumeVariantInput.parse(req.body);
    await applicationExists(pool, id);
    await checkCoverage(pool, input);
    const { rows } = await pool.query(
      `INSERT INTO application_resume_variants (application_id, body, coverage)
       VALUES ($1, $2, $3) RETURNING ${columns}`,
      [id, input.body, JSON.stringify(normalized(input))],
    );
    res.status(201).json({ variant: rows[0] });
  });

  app.put('/api/applications/:id/resume-variants/:variantId', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const variantId = parseId(req.params['variantId'], 'resume variant');
    const input = resumeVariantInput.parse(req.body);
    await checkCoverage(pool, input);
    const { rows } = await pool.query(
      `UPDATE application_resume_variants SET body = $3, coverage = $4, updated_at = now()
       WHERE id = $2 AND application_id = $1 RETURNING ${columns}`,
      [id, variantId, input.body, JSON.stringify(normalized(input))],
    );
    if (!rows[0]) throw new HttpError(404, 'Resume variant not found');
    res.json({ variant: rows[0] });
  });

  app.delete('/api/applications/:id/resume-variants/:variantId', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const variantId = parseId(req.params['variantId'], 'resume variant');
    const { rowCount } = await pool.query(
      'DELETE FROM application_resume_variants WHERE id = $2 AND application_id = $1',
      [id, variantId],
    );
    if (rowCount === 0) throw new HttpError(404, 'Resume variant not found');
    res.status(204).end();
  });
}
