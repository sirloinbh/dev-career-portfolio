import type { Express } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import { withTransaction } from '../standard/db.js';
import { HttpError, parseId } from '../standard/http.js';
import { objectBodyError, requiredText } from './shared.js';

// The saved draft of one application form (#304): a list of question and answer blocks the owner edits. Saving
// replaces the whole list, like the cover letter questions of an application.

const maxBlocks = 10;
const maxAnswer = 5000;

const blockInput = z.object(
  {
    question: requiredText('Question', 500),
    answer: z
      .string({ error: 'Answer must be text' })
      .max(maxAnswer, `Answer must be at most ${String(maxAnswer)} characters`),
    aiWritten: z.boolean({ error: 'aiWritten must be true or false' }),
    feedback: z
      .enum(['useful', 'not_useful'], { error: 'feedback must be useful or not_useful' })
      .nullish(),
  },
  { error: 'Every draft block must be an object' },
);

export const resumeDraftInput = z.object(
  {
    blocks: z
      .array(blockInput, { error: 'Send the draft (blocks) as an array' })
      .min(1, 'A draft needs at least one block')
      .max(maxBlocks, `A draft can have at most ${String(maxBlocks)} blocks`),
  },
  objectBodyError,
);

const columns = `question, answer, ai_written AS "aiWritten", feedback, updated_at AS "updatedAt"`;

const formNotFound = () => new HttpError(404, 'Application form not found');

type Db = Pick<Pool, 'query'>;

async function readDraft(db: Db, formId: number) {
  const { rows } = await db.query(
    `SELECT ${columns} FROM resume_drafts WHERE application_form_id = $1 ORDER BY position`,
    [formId],
  );
  return rows as {
    question: string;
    answer: string;
    aiWritten: boolean;
    feedback: 'useful' | 'not_useful' | null;
    updatedAt: string;
  }[];
}

export function registerResumeDraftRoutes(app: Express, pool: Pool) {
  const formExists = async (db: Db, id: number) => {
    const { rowCount } = await db.query('SELECT 1 FROM application_forms WHERE id = $1', [id]);
    if (rowCount === 0) throw formNotFound();
  };

  app.get('/api/application-forms/:id/draft', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    await formExists(pool, id);
    res.json({ blocks: await readDraft(pool, id) });
  });

  app.put('/api/application-forms/:id/draft', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    const input = resumeDraftInput.parse(req.body);
    const blocks = await withTransaction<Awaited<ReturnType<typeof readDraft>>, PoolClient>(
      pool,
      async (client) => {
        await formExists(client, id);
        await client.query('DELETE FROM resume_drafts WHERE application_form_id = $1', [id]);
        await client.query(
          `INSERT INTO resume_drafts (application_form_id, position, question, answer, ai_written, feedback)
         SELECT $1, ordinality - 1, question, answer, ai_written, feedback
         FROM unnest($2::text[], $3::text[], $4::boolean[], $5::text[]) WITH ORDINALITY AS t(question, answer, ai_written, feedback, ordinality)`,
          [
            id,
            input.blocks.map((block) => block.question),
            input.blocks.map((block) => block.answer),
            input.blocks.map((block) => block.aiWritten),
            input.blocks.map((block) => block.feedback ?? null),
          ],
        );
        return readDraft(client, id);
      },
    );
    res.json({ blocks });
  });

  app.delete('/api/application-forms/:id/draft', async (req, res) => {
    const id = parseId(req.params.id, 'application form');
    await formExists(pool, id);
    await pool.query('DELETE FROM resume_drafts WHERE application_form_id = $1', [id]);
    res.status(204).end();
  });
}
