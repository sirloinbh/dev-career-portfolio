import type { Express } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import {
  type CertManagerClient,
  CertManagerUnavailableError,
  notConnectedClient,
} from '../cert-manager-client.js';
import { withTransaction } from '../standard/db.js';
import { HttpError, parseId } from '../standard/http.js';
import { calendarDate, objectBodyError, optionalText, requiredText } from './shared.js';

export const certificationInput = z
  .object(
    {
      name: requiredText('Certification name', 100),
      issuer: requiredText('Issuer', 100),
      acquiredDate: calendarDate('Date earned'),
      // No expiry stays NULL. An expiry already past is still stored: the screen marks it (#46).
      expiryDate: calendarDate('Expiry date').nullable().default(null),
      // Text, not a number: results come as "905", "Grade 1" or "IH".
      score: optionalText('Score or grade', 50),
      memo: optionalText('Notes', 2000),
    },
    objectBodyError,
  )
  .superRefine((input, ctx) => {
    // The same day is allowed; only an expiry before the acquisition is impossible.
    if (input.expiryDate !== null && input.expiryDate < input.acquiredDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['expiryDate'],
        message: 'Expiry date cannot be earlier than the date earned',
      });
    }
  });

type CertificationRow = { id: number } & Record<string, unknown>;

const columns = `id, name, issuer, acquired_date AS "acquiredDate",
  expiry_date AS "expiryDate", score, memo, cert_manager_id AS "certManagerId"`;

const notFoundError = () => new HttpError(404, 'Certification not found');

/** The certifications in the order the list shows them. `limit` bounds the result for callers that need it (the AI tool). */
export async function listCertifications(db: Pick<Pool, 'query'>, limit?: number) {
  // The same acquisition date shows the one added last first.
  const { rows } = await db.query<CertificationRow>(
    `SELECT ${columns} FROM certifications
     ORDER BY acquired_date DESC, certifications.id DESC${limit === undefined ? '' : ' LIMIT $1'}`,
    limit === undefined ? [] : [limit],
  );
  return rows;
}

/** The result of one import: how many rows were added, changed, left as they were, and how many items were skipped. */
export type ImportResult = { created: number; updated: number; unchanged: number; skipped: number };

export function registerCertificationRoutes(
  app: Express,
  pool: Pool,
  certManager: CertManagerClient = notConnectedClient,
) {
  app.get('/api/certifications', async (_req, res) => {
    res.json({ certifications: await listCertifications(pool) });
  });

  app.get('/api/certifications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'certification');
    const { rows } = await pool.query<CertificationRow>(
      `SELECT ${columns} FROM certifications WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) throw notFoundError();
    res.json({ certification: rows[0] });
  });

  // #297: copies the earned certifications of Cert Manager. A row with the same cert_manager_id is updated (memo kept),
  // a new key is added, and manually entered rows are never touched.
  app.post('/api/certifications/import-cert-manager', async (_req, res) => {
    let answer;
    try {
      answer = await certManager.listEarned();
    } catch (error) {
      if (error instanceof CertManagerUnavailableError) throw new HttpError(503, error.message);
      throw new HttpError(503, 'Cert Manager could not be reached. Try again later');
    }
    const result = await withTransaction<ImportResult, PoolClient>(pool, async (client) => {
      let created = 0;
      let updated = 0;
      for (const item of answer.items) {
        // xmax is 0 for a row this statement inserted; the WHERE keeps an identical row out of the update.
        const { rows } = await client.query<{ inserted: boolean }>(
          `INSERT INTO certifications (name, issuer, acquired_date, expiry_date, score, cert_manager_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (cert_manager_id) DO UPDATE
             SET name = EXCLUDED.name, issuer = EXCLUDED.issuer, acquired_date = EXCLUDED.acquired_date,
                 expiry_date = EXCLUDED.expiry_date, score = EXCLUDED.score, updated_at = now()
             WHERE (certifications.name, certifications.issuer, certifications.acquired_date,
                    certifications.expiry_date, certifications.score)
               IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.issuer, EXCLUDED.acquired_date,
                    EXCLUDED.expiry_date, EXCLUDED.score)
           RETURNING (xmax = 0) AS inserted`,
          [item.name, item.issuer, item.acquiredDate, item.expiryDate, item.score, item.externalId],
        );
        if (rows[0]?.inserted) created += 1;
        else if (rows[0]) updated += 1;
      }
      return {
        created,
        updated,
        unchanged: answer.items.length - created - updated,
        skipped: answer.skipped,
      };
    });
    res.json({ import: result });
  });

  app.post('/api/certifications', async (req, res) => {
    const input = certificationInput.parse(req.body);
    const { rows } = await pool.query<CertificationRow>(
      `INSERT INTO certifications (name, issuer, acquired_date, expiry_date, score, memo)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${columns}`,
      [input.name, input.issuer, input.acquiredDate, input.expiryDate, input.score, input.memo],
    );
    res.status(201).json({ certification: rows[0] });
  });

  app.put('/api/certifications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'certification');
    const input = certificationInput.parse(req.body);
    // A row copied from Cert Manager takes the update only when its imported fields are unchanged (the browser sends
    // the whole form, so a notes-only edit passes). Otherwise nothing is updated and the check below tells why.
    const { rows } = await pool.query<CertificationRow>(
      `UPDATE certifications
       SET name = $2, issuer = $3, acquired_date = $4, expiry_date = $5, score = $6, memo = $7,
           updated_at = now()
       WHERE id = $1
         AND (cert_manager_id IS NULL
              OR (name, issuer, acquired_date, expiry_date, score)
                 IS NOT DISTINCT FROM ($2::text, $3::text, $4::date, $5::date, $6::text))
       RETURNING ${columns}`,
      [id, input.name, input.issuer, input.acquiredDate, input.expiryDate, input.score, input.memo],
    );
    if (rows.length === 0) {
      const { rowCount } = await pool.query('SELECT 1 FROM certifications WHERE id = $1', [id]);
      if (rowCount === 0) throw notFoundError();
      throw new HttpError(
        400,
        'This certification comes from Cert Manager. Only the notes can be changed here',
      );
    }
    res.json({ certification: rows[0] });
  });

  app.delete('/api/certifications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'certification');
    const { rowCount } = await pool.query('DELETE FROM certifications WHERE id = $1', [id]);
    if (rowCount === 0) throw notFoundError();
    res.status(204).end();
  });
}
