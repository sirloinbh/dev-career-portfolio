import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { HttpError, parseId } from '../standard/http.js';
import { objectBodyError, oneOfError, optionalLink, requiredText } from './shared.js';

const brandingPlatforms = [
  'linkedin',
  'github',
  'youtube',
  'blog',
  'x',
  'instagram',
  'other',
] as const;

export const brandingLinkInput = z.object(
  {
    platform: z.enum(brandingPlatforms, { error: oneOfError('Platform', brandingPlatforms) }),
    label: requiredText('Label', 60),
    // optionalLink checks http(s) and spaces; a link here is required, so a blank value is refused too.
    url: optionalLink('Link').refine((value) => value !== null, { error: 'Link is required' }),
    // Missing: a new link goes last, and an edit keeps its place.
    sortOrder: z
      .number({ error: 'Order must be a whole number' })
      .int({ error: 'Order must be a whole number' })
      .min(0, 'Order must be 0 or more')
      .max(100000, 'Order must be at most 100000')
      .optional(),
  },
  objectBodyError,
);

type BrandingLinkRow = { id: number } & Record<string, unknown>;

const columns = `id, platform, label, url, sort_order AS "sortOrder"`;

const notFoundError = () => new HttpError(404, 'Branding link not found');

export function registerBrandingLinkRoutes(app: Express, pool: Pool) {
  app.get('/api/branding-links', async (_req, res) => {
    const { rows } = await pool.query<BrandingLinkRow>(
      `SELECT ${columns} FROM branding_links ORDER BY sort_order, id`,
    );
    res.json({ brandingLinks: rows });
  });

  app.post('/api/branding-links', async (req, res) => {
    const input = brandingLinkInput.parse(req.body);
    const { rows } = await pool.query<BrandingLinkRow>(
      `INSERT INTO branding_links (platform, label, url, sort_order)
       VALUES ($1, $2, $3, COALESCE($4, (SELECT COALESCE(MAX(sort_order) + 1, 0) FROM branding_links)))
       RETURNING ${columns}`,
      [input.platform, input.label, input.url, input.sortOrder ?? null],
    );
    res.status(201).json({ brandingLink: rows[0] });
  });

  app.put('/api/branding-links/:id', async (req, res) => {
    const id = parseId(req.params.id, 'branding link');
    const input = brandingLinkInput.parse(req.body);
    const { rows } = await pool.query<BrandingLinkRow>(
      `UPDATE branding_links
       SET platform = $2, label = $3, url = $4, sort_order = COALESCE($5, sort_order), updated_at = now()
       WHERE id = $1
       RETURNING ${columns}`,
      [id, input.platform, input.label, input.url, input.sortOrder ?? null],
    );
    if (rows.length === 0) throw notFoundError();
    res.json({ brandingLink: rows[0] });
  });

  app.delete('/api/branding-links/:id', async (req, res) => {
    const id = parseId(req.params.id, 'branding link');
    const { rowCount } = await pool.query('DELETE FROM branding_links WHERE id = $1', [id]);
    if (rowCount === 0) throw notFoundError();
    res.status(204).end();
  });
}
