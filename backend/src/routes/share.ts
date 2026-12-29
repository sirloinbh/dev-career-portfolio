import { createHash, randomBytes } from 'node:crypto';

import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { HttpError, parseId } from '../standard/http.js';
import { themeTokensSchema } from '../theme-tokens.js';
import { userPool } from '../user-scope.js';
import { objectBodyError, requiredText } from './shared.js';

// Share links (#236). A link opens a read-only page with only the items it names. The decision is in
// docs/decisions/0001-portfolio-sharing-access.md: the whole app is behind the sign-in, and the public
// routes are GET /api/share/:token here and GET /api/home (0002-public-home-page.md). The token is random, only its SHA-256 hash is stored, and a revoked link stops working.

const shareKinds = [
  'careers',
  'projects',
  'educations',
  'certifications',
  'brandingLinks',
] as const;
type ShareKind = (typeof shareKinds)[number];

const idsError = 'Item ids must be a list of ids';
const linkedId = (name: string) =>
  z
    .int({ error: `Invalid ${name} ID` })
    .min(1, `Invalid ${name} ID`)
    .max(999_999_999_999_999, `Invalid ${name} ID`)
    .nullable()
    .default(null);
const idList = z
  .array(
    z.number({ error: idsError }).int(idsError).min(1, idsError).max(999_999_999_999_999, idsError),
    { error: idsError },
  )
  .max(100, 'At most 100 items of one kind can be shared')
  .default([]);

export const shareLinkInput = z
  .object(
    {
      label: requiredText('Label', 100),
      careers: idList,
      projects: idList,
      educations: idList,
      certifications: idList,
      // The owner's SNS and web links (#300); a link created before they existed has none.
      brandingLinks: idList,
      // #466: a company theme (applied to the shared page only) and a tailored resume variant (shown as text).
      companyThemeId: linkedId('company theme'),
      resumeVariantId: linkedId('resume variant'),
    },
    objectBodyError,
  )
  .refine(
    (input) => input.resumeVariantId !== null || shareKinds.some((kind) => input[kind].length > 0),
    {
      error: 'Choose at least one item to share',
      path: ['careers'],
    },
  );

// 32 random bytes as base64url: always 43 characters of this alphabet. Anything else cannot be a token, so it is
// refused before a query runs.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// Longer than the undo toast, which stays while the pointer is on it.
const RESTORE_SECONDS = 60;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

type LinkRow = {
  id: number;
  label: string;
  items: Partial<Record<ShareKind, number[]>>;
  companyThemeId?: number | null;
  resumeVariantId?: number | null;
  createdAt: string;
  revokedAt: string | null;
};

const linkColumns = `id, label, items, company_theme_id AS "companyThemeId", resume_variant_id AS "resumeVariantId", created_at AS "createdAt", revoked_at AS "revokedAt"`;

function present(row: LinkRow) {
  return {
    id: row.id,
    label: row.label,
    counts: Object.fromEntries(shareKinds.map((kind) => [kind, row.items[kind]?.length ?? 0])),
    companyThemeId: row.companyThemeId ?? null,
    resumeVariantId: row.resumeVariantId ?? null,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
  };
}

// What a visitor may see: explicit columns only, so a new private column never leaks by accident. Memos, GPA and
// scores stay private.
const publicQueries: Record<ShareKind, string> = {
  careers: `SELECT id, company, department, position, employment_type AS "employmentType",
      start_date AS "startDate", end_date AS "endDate", duties, achievements
    FROM careers WHERE id = ANY($1::bigint[]) ORDER BY start_date DESC, id DESC`,
  projects: `SELECT id, name, organization, start_date AS "startDate", end_date AS "endDate", role, summary,
      contributions, repository_url AS "repositoryUrl", service_url AS "serviceUrl",
      COALESCE((SELECT json_agg(s.name ORDER BY lower(s.name) COLLATE "C", s.id)
                FROM project_skills ps JOIN skills s ON s.id = ps.skill_id
                WHERE ps.project_id = projects.id), '[]'::json) AS "skills"
    FROM projects WHERE id = ANY($1::bigint[]) ORDER BY start_date DESC, id DESC`,
  educations: `SELECT id, school, major, degree, status, start_date AS "startDate", end_date AS "endDate"
    FROM educations WHERE id = ANY($1::bigint[]) ORDER BY start_date DESC, id DESC`,
  certifications: `SELECT id, name, issuer, acquired_date AS "acquiredDate", expiry_date AS "expiryDate"
    FROM certifications WHERE id = ANY($1::bigint[]) ORDER BY acquired_date DESC, id DESC`,
  brandingLinks: `SELECT id, platform, label, url
    FROM branding_links WHERE id = ANY($1::bigint[]) ORDER BY sort_order, id`,
};

const linkNotFound = () => new HttpError(404, 'Share link not found');

/**
 * The public read-only route. app.ts registers it BEFORE the sign-in guard; it is the only route that is. It answers
 * GET only, and the same 404 for a malformed, unknown or revoked token, so a token cannot be probed.
 */
/**
 * The unrevoked link behind a token, with the user who made it. A visitor has no user, so the policy
 * `share_links_public_lookup` lets this one read through `app.share_token_hash`, set for this transaction only: it opens
 * one link whose token the visitor already holds, nothing else.
 */
async function findPublicLink(pool: Pool, tokenHash: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.share_token_hash', $1, true)", [tokenHash]);
    const { rows } = await client.query<LinkRow & { userId: string }>(
      `SELECT ${linkColumns}, user_id AS "userId" FROM share_links WHERE token_hash = $1 AND revoked_at IS NULL`,
      [tokenHash],
    );
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function registerPublicShareRoutes(app: Express, pool: Pool) {
  app.get('/api/share/:token', async (req, res) => {
    const { token } = req.params;
    if (!TOKEN_PATTERN.test(token)) throw linkNotFound();
    const found = await findPublicLink(pool, hashToken(token));
    if (!found) throw linkNotFound();
    const { userId, ...link } = found;
    // Everything the page shows is read as the person who made the link, never as a visitor (#353).
    const db = userPool(pool, userId);
    // The link's name is the owner's private note, so it is not part of the answer (#517).
    const body: Record<string, unknown> = {};
    for (const kind of shareKinds) {
      const ids = link.items[kind] ?? [];
      body[kind] = ids.length === 0 ? [] : (await db.query(publicQueries[kind], [ids])).rows;
    }
    // A shared page is for the people holding the link: keep it out of caches, search engines and referrers.
    // The named theme: its tokens only, read back through the same schema that guards a save, so nothing but colours,
    // one listed font, a radius and a density can reach the page. A theme that no longer parses is left out.
    body['companyTheme'] = null;
    if (link.companyThemeId != null) {
      const { rows: themes } = await db.query<{ tokens: unknown }>(
        'SELECT tokens::jsonb AS tokens FROM company_themes WHERE id = $1',
        [link.companyThemeId],
      );
      const parsed = themeTokensSchema.safeParse(themes[0]?.tokens);
      if (parsed.success) body['companyTheme'] = { tokens: parsed.data };
    }
    // The named resume variant: its text only, never the coverage report.
    body['resumeVariant'] = null;
    if (link.resumeVariantId != null) {
      const { rows: variants } = await db.query<{ id: number; body: string }>(
        'SELECT id, body FROM application_resume_variants WHERE id = $1',
        [link.resumeVariantId],
      );
      if (variants[0]) body['resumeVariant'] = variants[0];
    }
    res.set({
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    });
    res.json(body);
  });
}

/** Creating, listing and revoking links. Registered after the sign-in guard like every other route. */
export function registerShareLinkRoutes(app: Express, pool: Pool) {
  app.get('/api/share-links', async (_req, res) => {
    const { rows } = await pool.query<LinkRow>(
      `SELECT ${linkColumns} FROM share_links ORDER BY created_at DESC, id DESC`,
    );
    res.json({ shareLinks: rows.map(present) });
  });

  app.post('/api/share-links', async (req, res) => {
    const input = shareLinkInput.parse(req.body);
    // The named theme and variant must exist now; a missing one is a 404 with its own message.
    for (const [id, table, message] of [
      [input.companyThemeId, 'company_themes', 'Company theme not found'],
      [input.resumeVariantId, 'application_resume_variants', 'Resume variant not found'],
    ] as const) {
      if (id === null) continue;
      const { rowCount } = await pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id]);
      if (rowCount === 0) throw new HttpError(404, message);
    }
    const token = randomBytes(32).toString('base64url');
    const items = Object.fromEntries(shareKinds.map((kind) => [kind, [...new Set(input[kind])]]));
    const { rows } = await pool.query<LinkRow>(
      `INSERT INTO share_links (label, token_hash, items, company_theme_id, resume_variant_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${linkColumns}`,
      [
        input.label,
        hashToken(token),
        JSON.stringify(items),
        input.companyThemeId,
        input.resumeVariantId,
      ],
    );
    const [row] = rows;
    if (!row) throw new Error('INSERT INTO share_links returned no row');
    // The token is in this answer only; it cannot be read again.
    res.status(201).json({ shareLink: present(row), token });
  });

  app.post('/api/share-links/:id/revoke', async (req, res) => {
    const id = parseId(req.params.id, 'share link');
    const { rows } = await pool.query<LinkRow>(
      `UPDATE share_links SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1
       RETURNING ${linkColumns}`,
      [id],
    );
    if (!rows[0]) throw linkNotFound();
    res.json({ shareLink: present(rows[0]) });
  });

  // Undo of "Turn off" (#519): the link is revoked at once, and can be turned back on only for a short time after.
  app.post('/api/share-links/:id/restore', async (req, res) => {
    const id = parseId(req.params.id, 'share link');
    const { rows } = await pool.query<LinkRow>(
      `UPDATE share_links SET revoked_at = NULL
       WHERE id = $1 AND revoked_at > now() - make_interval(secs => $2)
       RETURNING ${linkColumns}`,
      [id, RESTORE_SECONDS],
    );
    if (rows[0]) return res.json({ shareLink: present(rows[0]) });
    const { rowCount } = await pool.query('SELECT 1 FROM share_links WHERE id = $1', [id]);
    if (rowCount === 0) throw linkNotFound();
    throw new HttpError(409, 'This link can no longer be turned back on. Create a new one.');
  });
}
