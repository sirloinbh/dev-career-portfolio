import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

type FollowUp = { id: number; text: string; done: boolean };
type Note = { id: number; date: string; title: string; body: string | null; followUps: FollowUp[] };

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'search notes are added, edited, ticked, listed newest first and deleted',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM search_notes');

    await withApi(pool, async (call) => {
      const add = async (body: Record<string, unknown>) => {
        const response = await call('/api/search-notes', { method: 'POST', body });
        assert.equal(response.status, 201);
        return response.data['searchNote'] as Note;
      };

      const older = await add({ date: '2026-11-20', title: '  Older round ' });
      assert.deepEqual(older, {
        id: older.id,
        date: '2026-11-20',
        title: 'Older round',
        body: null,
        followUps: [],
      });
      const newer = await add({
        date: '2026-12-01',
        title: '1차 검색',
        body: '카카오, 네이버 확인',
        followUps: [{ text: 'Re-check LG Electronics' }, { text: 'Re-check LG CNS', done: true }],
      });
      assert.deepEqual(
        newer.followUps.map((item) => [item.text, item.done]),
        [
          ['Re-check LG Electronics', false],
          ['Re-check LG CNS', true],
        ],
      );

      const listed = await call('/api/search-notes');
      assert.equal(listed.status, 200);
      assert.deepEqual(
        (listed.data['searchNotes'] as Note[]).map((note) => note.title),
        ['1차 검색', 'Older round'],
      );

      // Ticking changes one follow-up and nothing else.
      const [first, second] = newer.followUps as [FollowUp, FollowUp];
      const ticked = await call(
        `/api/search-notes/${String(newer.id)}/follow-ups/${String(first.id)}`,
        {
          method: 'PATCH',
          body: { done: true },
        },
      );
      assert.equal(ticked.status, 200);
      assert.deepEqual(
        (ticked.data['searchNote'] as Note).followUps.map((item) => item.done),
        [true, true],
      );
      const unticked = await call(
        `/api/search-notes/${String(newer.id)}/follow-ups/${String(second.id)}`,
        { method: 'PATCH', body: { done: false } },
      );
      assert.deepEqual(
        (unticked.data['searchNote'] as Note).followUps.map((item) => item.done),
        [true, false],
      );
      // A follow-up of another note is not found through this note.
      const wrongNote = await call(
        `/api/search-notes/${String(older.id)}/follow-ups/${String(first.id)}`,
        { method: 'PATCH', body: { done: false } },
      );
      assert.equal(wrongNote.status, 404);
      assert.equal(wrongNote.data['error'], 'Follow-up not found');

      // An edit keeps the follow-up that has its id, drops the one left out and adds the new one.
      const edited = await call(`/api/search-notes/${String(newer.id)}`, {
        method: 'PUT',
        body: {
          date: '2026-12-02',
          title: 'Renamed',
          body: '',
          followUps: [
            { text: 'Apply to Kakao' },
            { id: first.id, text: 'Re-check LG', done: true },
          ],
        },
      });
      assert.equal(edited.status, 200);
      const note = edited.data['searchNote'] as Note;
      assert.equal(note.date, '2026-12-02');
      assert.equal(note.title, 'Renamed');
      assert.equal(note.body, null);
      assert.deepEqual(
        note.followUps.map((item) => [item.text, item.done]),
        [
          ['Apply to Kakao', false],
          ['Re-check LG', true],
        ],
      );
      assert.equal(note.followUps[1]?.id, first.id);
      const gone = await pool.query('SELECT 1 FROM search_note_follow_ups WHERE id = $1', [
        second.id,
      ]);
      assert.equal(gone.rowCount, 0);

      // A follow-up id of another note is a conflict and changes nothing.
      const stolen = await call(`/api/search-notes/${String(older.id)}`, {
        method: 'PUT',
        body: {
          date: '2026-11-20',
          title: 'Older round',
          followUps: [{ id: first.id, text: 'x' }],
        },
      });
      assert.equal(stolen.status, 409);

      const missing = await call('/api/search-notes/999999', {
        method: 'PUT',
        body: { date: '2026-11-20', title: 'x' },
      });
      assert.equal(missing.status, 404);
      assert.equal(missing.data['error'], 'Search note not found');

      // Deleting a note removes its follow-ups.
      const removed = await call(`/api/search-notes/${String(newer.id)}`, { method: 'DELETE' });
      assert.equal(removed.status, 204);
      const left = await pool.query('SELECT 1 FROM search_note_follow_ups');
      assert.equal(left.rowCount, 0);
      const again = await call(`/api/search-notes/${String(newer.id)}`, { method: 'DELETE' });
      assert.equal(again.status, 404);
    });
  },
);
