import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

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
  expiry_date AS "expiryDate", score, memo`;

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

export function registerCertificationRoutes(app: Express, pool: Pool) {
  app.get('/api/certifications', async (_req, res) => {
    res.json({ certifications: await listCertifications(pool) });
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
    const { rows } = await pool.query<CertificationRow>(
      `UPDATE certifications
       SET name = $2, issuer = $3, acquired_date = $4, expiry_date = $5, score = $6, memo = $7,
           updated_at = now()
       WHERE id = $1
       RETURNING ${columns}`,
      [id, input.name, input.issuer, input.acquiredDate, input.expiryDate, input.score, input.memo],
    );
    if (rows.length === 0) throw notFoundError();
    res.json({ certification: rows[0] });
  });

  app.delete('/api/certifications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'certification');
    const { rowCount } = await pool.query('DELETE FROM certifications WHERE id = $1', [id]);
    if (rowCount === 0) throw notFoundError();
    res.status(204).end();
  });
}
