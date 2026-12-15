import type { Express } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import { withTransaction } from '../standard/db.js';
import { HttpError, parseId } from '../standard/http.js';
import { calendarDate, objectBodyError, optionalText, requiredText } from './shared.js';

// Search notes (#442): dated notes on how a posting list was gathered, each with follow-ups that can be ticked off.
const maxFollowUps = 30;
const followUpIdError = 'Invalid follow-up ID';

const followUpInput = z.object(
  {
    // A follow-up that is already saved keeps its id; a new one has none.
    id: z
      .int({ error: followUpIdError })
      .min(1, followUpIdError)
      .max(999_999_999_999_999, followUpIdError)
      .optional(),
    text: requiredText('Follow-up', 300),
    done: z.boolean({ error: 'Done must be true or false' }).default(false),
  },
  { error: 'Follow-up must be an object' },
);

export const searchNoteInput = z.object(
  {
    date: calendarDate('Date'),
    title: requiredText('Title', 120),
    body: optionalText('Body', 10_000),
    followUps: z
      .array(followUpInput, { error: 'Send the follow-up list (followUps) as an array' })
      .max(maxFollowUps, `A note can have at most ${String(maxFollowUps)} follow-ups`)
      .refine((items) => {
        const ids = items.flatMap((item) => (item.id === undefined ? [] : [item.id]));
        return new Set(ids).size === ids.length;
      }, 'The same follow-up appears twice')
      .default([]),
  },
  objectBodyError,
);

export const followUpDoneInput = z.object(
  { done: z.boolean({ error: 'Done must be true or false' }) },
  objectBodyError,
);

const noteOutput = z.object({
  id: z.int(),
  date: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  followUps: z.array(z.object({ id: z.int(), text: z.string(), done: z.boolean() })),
});
export const searchNoteResponse = z.object({ searchNote: noteOutput });
export const searchNoteListResponse = z.object({ searchNotes: z.array(noteOutput) });

type NoteRow = { id: number } & Record<string, unknown>;

const noteNotFound = () => new HttpError(404, 'Search note not found');
const followUpNotFound = () => new HttpError(404, 'Follow-up not found');

// Notes newest first; the follow-ups of each note in the order the owner wrote them.
const selectNotes = (where: string) => `
  SELECT n.id, to_char(n.note_date, 'YYYY-MM-DD') AS date, n.title, n.body,
         COALESCE((SELECT json_agg(json_build_object('id', f.id, 'text', f.text, 'done', f.done)
                                   ORDER BY f.position, f.id)
                   FROM search_note_follow_ups f WHERE f.search_note_id = n.id), '[]'::json) AS "followUps"
  FROM search_notes n ${where}
  ORDER BY n.note_date DESC, n.id DESC`;

async function readNote(db: Pool | PoolClient, id: number) {
  const { rows } = await db.query<NoteRow>(selectNotes('WHERE n.id = $1'), [id]);
  return rows[0];
}

type Input = z.output<typeof searchNoteInput>;

// Saves the follow-up list: ones left out are deleted, ones with an id are updated, ones without are added.
async function saveFollowUps(client: PoolClient, noteId: number, items: Input['followUps']) {
  const existing = await client.query<{ id: number }>(
    'SELECT id FROM search_note_follow_ups WHERE search_note_id = $1 FOR UPDATE',
    [noteId],
  );
  const known = new Set(existing.rows.map((row) => row.id));
  const keptIds = items.flatMap((item) => (item.id === undefined ? [] : [item.id]));
  if (keptIds.some((id) => !known.has(id))) {
    throw new HttpError(409, 'Some follow-ups do not belong to this note. Please reload the list');
  }
  await client.query(
    `DELETE FROM search_note_follow_ups
     WHERE search_note_id = $1 AND NOT (id = ANY($2::bigint[]))`,
    [noteId, keptIds],
  );
  for (const [position, item] of items.entries()) {
    if (item.id === undefined) {
      await client.query(
        `INSERT INTO search_note_follow_ups (search_note_id, position, text, done)
         VALUES ($1, $2, $3, $4)`,
        [noteId, position, item.text, item.done],
      );
    } else {
      await client.query(
        `UPDATE search_note_follow_ups
         SET position = $3, text = $4, done = $5, updated_at = now()
         WHERE id = $1 AND search_note_id = $2`,
        [item.id, noteId, position, item.text, item.done],
      );
    }
  }
}

export function registerSearchNoteRoutes(app: Express, pool: Pool) {
  app.get('/api/search-notes', async (_req, res) => {
    const { rows } = await pool.query<NoteRow>(selectNotes(''));
    res.json({ searchNotes: rows });
  });

  app.post('/api/search-notes', async (req, res) => {
    const input = searchNoteInput.parse(req.body);
    const note = await withTransaction<NoteRow | undefined, PoolClient>(pool, async (client) => {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO search_notes (note_date, title, body) VALUES ($1, $2, $3) RETURNING id`,
        [input.date, input.title, input.body],
      );
      const id = rows[0]?.id;
      if (id === undefined) throw new Error('Insert returned no row');
      await saveFollowUps(client, id, input.followUps);
      return readNote(client, id);
    });
    res.status(201).json({ searchNote: note });
  });

  app.put('/api/search-notes/:id', async (req, res) => {
    const id = parseId(req.params.id, 'search note');
    const input = searchNoteInput.parse(req.body);
    const note = await withTransaction<NoteRow | undefined, PoolClient>(pool, async (client) => {
      const { rowCount } = await client.query(
        `UPDATE search_notes SET note_date = $2, title = $3, body = $4, updated_at = now()
         WHERE id = $1`,
        [id, input.date, input.title, input.body],
      );
      if (rowCount === 0) throw noteNotFound();
      await saveFollowUps(client, id, input.followUps);
      return readNote(client, id);
    });
    res.json({ searchNote: note });
  });

  // Ticking a follow-up changes nothing else on the note.
  app.patch('/api/search-notes/:id/follow-ups/:followUpId', async (req, res) => {
    const id = parseId(req.params.id, 'search note');
    const followUpId = parseId(req.params.followUpId, 'follow-up');
    const { done } = followUpDoneInput.parse(req.body);
    const { rowCount } = await pool.query(
      `UPDATE search_note_follow_ups SET done = $3, updated_at = now()
       WHERE id = $1 AND search_note_id = $2`,
      [followUpId, id, done],
    );
    if (rowCount === 0) throw followUpNotFound();
    const note = await readNote(pool, id);
    if (!note) throw noteNotFound();
    res.json({ searchNote: note });
  });

  app.delete('/api/search-notes/:id', async (req, res) => {
    const id = parseId(req.params.id, 'search note');
    const { rowCount } = await pool.query('DELETE FROM search_notes WHERE id = $1', [id]);
    if (rowCount === 0) throw noteNotFound();
    res.status(204).end();
  });
}
