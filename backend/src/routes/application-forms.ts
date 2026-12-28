import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { extractPdfText, maxFormTextChars, normalizeText, PdfReadError } from '../pdf-text.js';
import { cleanFileName } from '../standard/files.js';
import { HttpError, parseId } from '../standard/http.js';
import { contentDisposition, receiveFile, sniffType } from './attachments.js';
import { objectBodyError } from './shared.js';

// Application forms (#301): the owner uploads a PDF or an image of a form. A PDF's text is read on the server; for an
// image or a scanned PDF the text stays empty and the owner pastes it. The text can be corrected at any time.

const columns = `id, application_id AS "applicationId", filename, content_type AS "contentType",
  size_bytes AS "sizeBytes", extracted_text AS "extractedText", created_at AS "createdAt",
  updated_at AS "updatedAt"`;

const notFoundError = () => new HttpError(404, 'Application form not found');

export const applicationFormTextInput = z.object(
  {
    extractedText: z
      .string({ error: 'Text must be text' })
      .max(maxFormTextChars, `Text must be at most ${String(maxFormTextChars)} characters`)
      .transform(normalizeText)
      .pipe(z.string().min(1, 'Text is required')),
    applicationId: z
      .int({ error: 'Application id must be a whole number' })
      .positive()
      .nullable()
      .optional(),
  },
  objectBodyError,
);

/** A link to an application that does not exist breaks a foreign key: answer it as a bad input. */
function linkError(error: unknown) {
  return (error as { code?: unknown }).code === '23503'
    ? new HttpError(400, 'Application not found')
    : error;
}

export function registerApplicationFormRoutes(app: Express, pool: Pool) {
  app.get('/api/application-forms', async (_req, res) => {
    const { rows } = await pool.query(`SELECT ${columns} FROM application_forms ORDER BY id DESC`);
    res.json({ applicationForms: rows });
  });

  app.get('/api/application-forms/:id', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    const { rows } = await pool.query(`SELECT ${columns} FROM application_forms WHERE id = $1`, [
      id,
    ]);
    if (!rows[0]) throw notFoundError();
    res.json({ applicationForm: rows[0] });
  });

  app.post('/api/application-forms', receiveFile, async (req, res) => {
    const file = req.file;
    if (!file || file.size === 0) throw new HttpError(400, 'Choose a file to upload');
    const type = sniffType(file.buffer);
    if (!type) throw new HttpError(400, 'File must be a PDF, PNG, JPEG or WebP');
    let text = '';
    if (type === 'application/pdf') {
      try {
        text = await extractPdfText(file.buffer);
      } catch (error) {
        if (error instanceof PdfReadError) throw new HttpError(400, error.message);
        throw error;
      }
    }
    const { rows } = await pool.query(
      `INSERT INTO application_forms (filename, content_type, size_bytes, data, extracted_text)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${columns}`,
      [cleanFileName(file.originalname), type, file.size, file.buffer, text],
    );
    res.status(201).json({ applicationForm: rows[0] });
  });

  app.put('/api/application-forms/:id', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    const input = applicationFormTextInput.parse(req.body);
    try {
      const { rows } = await pool.query(
        `UPDATE application_forms
         SET extracted_text = $2,
             application_id = CASE WHEN $3::boolean THEN $4::bigint ELSE application_id END,
             updated_at = now()
         WHERE id = $1
         RETURNING ${columns}`,
        [id, input.extractedText, input.applicationId !== undefined, input.applicationId ?? null],
      );
      if (!rows[0]) throw notFoundError();
      res.json({ applicationForm: rows[0] });
    } catch (error) {
      throw linkError(error);
    }
  });

  app.get('/api/application-forms/:id/file', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    const { rows } = await pool.query<{ filename: string; contentType: string; data: Buffer }>(
      `SELECT filename, content_type AS "contentType", data FROM application_forms WHERE id = $1`,
      [id],
    );
    const row = rows[0];
    if (!row) throw notFoundError();
    res
      .status(200)
      .set({
        'Content-Type': row.contentType,
        'Content-Length': String(row.data.length),
        'Content-Disposition': contentDisposition(row.filename),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      })
      .end(row.data);
  });

  app.delete('/api/application-forms/:id', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    const { rowCount } = await pool.query('DELETE FROM application_forms WHERE id = $1', [id]);
    if (rowCount === 0) throw notFoundError();
    res.status(204).end();
  });
}
