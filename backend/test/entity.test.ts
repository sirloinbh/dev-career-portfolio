import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { defineEntity } from '../src/entity.js';
import { withApi } from './helpers.js';

type Input = { name: string; startDate: string; score: number | null };

const thing = defineEntity<Input>({
  table: 'things',
  label: 'Thing',
  fields: { name: 'name', startDate: 'start_date', score: { column: 'score', number: true } },
});

function recordingDb(rows: unknown[] = [], rowCount = rows.length) {
  const calls: { sql: string; values: unknown[] }[] = [];
  const db = {
    query: async (sql: string, values: unknown[] = []) => {
      calls.push({ sql: sql.replace(/\s+/g, ' '), values });
      return { rows, rowCount };
    },
  } as unknown as Pool;
  return { db, calls };
}

const input: Input = { name: 'a', startDate: '2026-01-02', score: 3.5 };

test('the SELECT list, INSERT and UPDATE all come from the one field map', async () => {
  assert.equal(thing.columns, 'id, name, start_date AS "startDate", score::float8 AS "score"');

  const insert = recordingDb([{ id: 1 }]);
  await thing.insert(insert.db, input);
  assert.deepEqual(insert.calls, [
    {
      sql: `INSERT INTO things (name, start_date, score) VALUES ($1, $2, $3) RETURNING ${thing.columns}`,
      values: ['a', '2026-01-02', 3.5],
    },
  ]);

  const update = recordingDb([{ id: 7 }]);
  await thing.update(update.db, 7, input);
  assert.deepEqual(update.calls, [
    {
      sql: `UPDATE things SET name = $2, start_date = $3, score = $4, updated_at = now() WHERE id = $1 RETURNING ${thing.columns}`,
      values: [7, 'a', '2026-01-02', 3.5],
    },
  ]);
});

test('a table without updated_at leaves it out of the UPDATE', async () => {
  const plain = defineEntity<{ name: string }>({
    table: 'plain',
    label: 'Plain',
    fields: { name: 'name' },
    touchUpdatedAt: false,
  });
  const { db, calls } = recordingDb([{ id: 1 }]);
  await plain.update(db, 1, { name: 'x' });
  assert.equal(calls[0]?.sql.includes('updated_at'), false);
});

test('list, get, update and remove answer 404 in English when nothing matches', async () => {
  const empty = recordingDb([], 0);
  await assert.rejects(thing.get(empty.db, 1), { status: 404, message: 'Thing not found' });
  await assert.rejects(thing.update(empty.db, 1, input), { status: 404 });
  await assert.rejects(thing.remove(empty.db, 1), { status: 404 });
  assert.deepEqual(await thing.list(empty.db, 'id'), []);
});

test('list adds a LIMIT only when one is given', async () => {
  const bounded = recordingDb();
  await thing.list(bounded.db, 'id DESC', 5);
  assert.deepEqual(bounded.calls[0]?.values, [5]);
  assert.ok(bounded.calls[0]?.sql.endsWith('ORDER BY id DESC LIMIT $1'));

  const all = recordingDb();
  await thing.list(all.db, 'id DESC');
  assert.deepEqual(all.calls[0]?.values, []);
  assert.ok(all.calls[0]?.sql.endsWith('ORDER BY id DESC'));
});

test('a list route can add fields to its answer (careers add the experience totals)', async () => {
  const rows = [
    {
      id: 1,
      company: 'A',
      department: '',
      position: '',
      employmentType: 'full_time',
      startDate: '2020-01-01',
      endDate: null,
      duties: '',
      achievements: '',
    },
  ];
  const pool = { query: async () => ({ rows, rowCount: 1 }) } as unknown as Pool;
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/careers');
    assert.equal(status, 200);
    assert.deepEqual(data['careers'], rows);
    assert.equal(typeof data['today'], 'string');
    assert.ok('experience' in data);
  });
});

test('a duplicate skill name is a 409 on create and update, and one skill carries its projects', async () => {
  const taken = Object.assign(new Error('duplicate'), {
    code: '23505',
    constraint: 'skills_name_unique',
  });
  const skill = { id: 4, name: 'TypeScript', category: 'language', proficiency: 4, memo: '' };
  const pool = {
    query: async (sql: string) => {
      if (sql.startsWith('INSERT') || sql.startsWith('UPDATE')) throw taken;
      if (sql.includes('FROM project_skills')) return { rows: [], rowCount: 0 };
      return { rows: [skill], rowCount: 1 };
    },
  } as unknown as Pool;
  await withApi(pool, async (call) => {
    const body = { name: 'TypeScript', category: 'language', proficiency: 4, memo: '' };
    for (const [path, method] of [
      ['/api/skills', 'POST'],
      ['/api/skills/4', 'PUT'],
    ] as const) {
      const { status, data } = await call(path, { method, body });
      assert.equal(status, 409);
      assert.equal(data['error'], 'This skill is already registered');
    }
    const one = await call('/api/skills/4');
    assert.deepEqual(one.data['skill'], { ...skill, projects: [], usedMonths: 0 });
  });
});

test('read-only columns are selected but never written, and a refused update says why', async () => {
  const guarded = defineEntity<{ name: string }>({
    table: 'guarded',
    label: 'Guarded',
    fields: { name: 'name' },
    readOnlyColumns: ['source_id AS "sourceId"'],
    updateWhere: 'source_id IS NULL',
    whenUpdateMissed: (_db, id) => Promise.resolve(new Error(`row ${String(id)} is locked`)),
  });
  assert.equal(guarded.columns, 'id, name, source_id AS "sourceId"');

  const insert = recordingDb([{ id: 1 }]);
  await guarded.insert(insert.db, { name: 'x' });
  assert.ok(insert.calls[0]?.sql.startsWith('INSERT INTO guarded (name) VALUES ($1)'));

  const update = recordingDb([], 0);
  await assert.rejects(guarded.update(update.db, 9, { name: 'x' }), /row 9 is locked/);
  assert.ok(update.calls[0]?.sql.includes('WHERE id = $1 AND source_id IS NULL RETURNING'));
});

test('a field can wrap its placeholder in an expression for INSERT and UPDATE', async () => {
  const ordered = defineEntity<{ label: string; sortOrder?: number }>({
    table: 'links',
    label: 'Link',
    fields: {
      label: 'label',
      sortOrder: {
        column: 'sort_order',
        insert: 'COALESCE(?, (SELECT count(*) FROM links))',
        update: 'COALESCE(?, sort_order)',
      },
    },
  });
  assert.equal(ordered.columns, 'id, label, sort_order AS "sortOrder"');

  const insert = recordingDb([{ id: 1 }]);
  await ordered.insert(insert.db, { label: 'a' });
  assert.ok(
    insert.calls[0]?.sql.startsWith(
      'INSERT INTO links (label, sort_order) VALUES ($1, COALESCE($2, (SELECT count(*) FROM links)))',
    ),
  );
  // A missing value stays undefined, which pg sends as NULL, so COALESCE takes the fallback.
  assert.deepEqual(insert.calls[0]?.values, ['a', undefined]);

  const update = recordingDb([{ id: 1 }]);
  await ordered.update(update.db, 1, { label: 'a', sortOrder: 2 });
  assert.ok(
    update.calls[0]?.sql.includes(
      'SET label = $2, sort_order = COALESCE($3, sort_order), updated_at = now()',
    ),
  );
});
