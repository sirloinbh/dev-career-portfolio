import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import {
  dataTables,
  exportFormat,
  exportVersion,
  withoutRetiredColumns,
} from '../src/routes/data.js';
import { withApi } from './helpers.js';

// A file that fails validation must be refused before the database is touched at all.
const refusingPool = {
  query: async () => {
    throw new Error('validation should have stopped this request');
  },
  connect: async () => {
    throw new Error('validation should have stopped this request');
  },
} as unknown as Pool;

const emptyTables = () => Object.fromEntries(dataTables.map((table) => [table.name, []]));
const valid = () => ({
  format: exportFormat,
  version: exportVersion,
  exportedAt: '2026-11-27T00:00:00.000Z',
  tables: emptyTables(),
});

async function expectRefused(body: unknown, message: string | RegExp) {
  await withApi(refusingPool, async (call) => {
    const { status, data } = await call('/api/data/import', { method: 'POST', body });
    assert.equal(status, 400);
    assert.match(String(data['error']), message instanceof RegExp ? message : new RegExp(message));
  });
}

test('a file that is not an export, or is the wrong version, is refused', async () => {
  await expectRefused('hello', 'Request body is not valid JSON');
  await expectRefused([], 'not a Dev Career Portfolio export');
  await expectRefused(
    { ...valid(), format: 'something-else' },
    'not a Dev Career Portfolio export',
  );
  await expectRefused({ ...valid(), version: 2 }, 'Unsupported export version');
  await expectRefused({ ...valid(), version: undefined }, 'Unsupported export version');
  await expectRefused({ ...valid(), exportedAt: undefined }, 'no export date');
});

test('a table this app does not know, a table that is not a list, or a row that is not an object is refused', async () => {
  await expectRefused({ ...valid(), tables: undefined }, /table/);
  await expectRefused({ ...valid(), tables: { ...emptyTables(), secrets: [] } }, /does not know/);
  await expectRefused({ ...valid(), tables: { ...emptyTables(), skills: {} } }, /list of rows/);
  await expectRefused({ ...valid(), tables: { ...emptyTables(), skills: ['x'] } }, /object/);
});

test('a file with no search note tables, as made before #442, passes validation (#448)', async () => {
  // Without the optional keys the file gets past the shape check and is only stopped later by the (refusing) pool.
  const {
    search_notes: _notes,
    search_note_follow_ups: _followUps,
    company_themes: _themes,
    application_tailoring: _tailoring,
    application_resume_variants: _variants,
    ...older
  } = emptyTables();
  await withApi(refusingPool, async (call) => {
    const { status, data } = await call('/api/data/import', {
      method: 'POST',
      body: { ...valid(), tables: older },
    });
    assert.notEqual(status, 400, String(data['error']));
  });
  // A required table is still required.
  const { skills: _skills, ...withoutSkills } = emptyTables();
  await expectRefused({ ...valid(), tables: withoutSkills }, /table/);
});

test('export format constants name every record table once', () => {
  const names = dataTables.map((table) => table.name);
  assert.equal(new Set(names).size, names.length);
  // A table comes after the tables it points to.
  assert.ok(names.indexOf('careers') < names.indexOf('projects'));
  assert.ok(names.indexOf('applications') < names.indexOf('cover_letter_questions'));
  assert.ok(names.indexOf('applications') < names.indexOf('interviews'));
  assert.ok(names.indexOf('applications') < names.indexOf('application_status_history'));
  assert.ok(names.indexOf('projects') < names.indexOf('project_skills'));
  assert.ok(names.indexOf('skills') < names.indexOf('project_skills'));
  assert.ok(names.indexOf('certifications') < names.indexOf('attachments'));
  assert.ok(names.indexOf('projects') < names.indexOf('attachments'));
  assert.ok(names.indexOf('search_notes') < names.indexOf('search_note_follow_ups'));
});

test('an older export that still has projects.technologies is read without that key, other tables untouched (#332)', () => {
  const tables = {
    projects: [
      { id: 1, name: 'A', technologies: ['TypeScript'] },
      { id: 2, name: 'B' },
    ],
    skills: [{ id: 1, name: 'technologies' }],
  };
  const cleaned = withoutRetiredColumns(tables);
  assert.deepEqual(cleaned['projects'], [
    { id: 1, name: 'A' },
    { id: 2, name: 'B' },
  ]);
  assert.deepEqual(cleaned['skills'], tables.skills);
  // The input is not changed, and a file without the key comes back equal.
  assert.deepEqual(tables.projects[0], { id: 1, name: 'A', technologies: ['TypeScript'] });
  assert.deepEqual(withoutRetiredColumns({ projects: [{ id: 2, name: 'B' }] }), {
    projects: [{ id: 2, name: 'B' }],
  });
});

// A file's own user_id is ignored: every row belongs to the user who imports it (#353).
test('the import ignores the user_id of a file', () => {
  assert.deepEqual(withoutRetiredColumns({ skills: [{ id: 1, name: 'x', user_id: 'someone' }] }), {
    skills: [{ id: 1, name: 'x' }],
  });
});

// #359: the export is written while rows are fetched, a few at a time, and still reads as one JSON document.
test('the export streams table by table in small batches and is one valid version 1 document', async () => {
  const fetchSizes: number[] = [];
  const remaining = new Map<string, number>();
  let table = '';
  const client = {
    release: () => undefined,
    query: async (sql: string) => {
      const declare = /FROM (\w+) t WHERE/.exec(sql);
      if (sql.includes('DECLARE')) {
        table = declare?.[1] ?? '';
        // 12 rows in every table that holds files, 450 in the others.
        remaining.set(table, table === 'attachments' || table === 'application_forms' ? 12 : 450);
        return { rows: [] };
      }
      const fetch = /^FETCH (\d+)/.exec(sql);
      if (fetch) {
        const size = Number(fetch[1]);
        fetchSizes.push(size);
        const left = remaining.get(table) ?? 0;
        const count = Math.min(size, left);
        remaining.set(table, left - count);
        return { rows: Array.from({ length: count }, (_, id) => ({ record: { id, table } })) };
      }
      return { rows: [] }; // BEGIN, CLOSE, COMMIT and the Level tables
    },
  };
  const pool = { connect: async () => client } as unknown as Pool;
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/data/export');
    assert.equal(status, 200);
    const file = data as { format: string; version: number; tables: Record<string, unknown[]> };
    assert.equal(file.format, exportFormat);
    assert.equal(file.version, exportVersion);
    assert.deepEqual(
      Object.keys(file.tables),
      dataTables.map((entry) => entry.name),
    );
    assert.equal(file.tables['careers']?.length, 450);
    assert.equal(file.tables['attachments']?.length, 12);
    assert.equal(file.tables['app_settings']?.length, 450);
  });
  // Files are read 5 rows at a time, everything else 200 at a time; nothing asks for a whole table.
  assert.equal(Math.max(...fetchSizes), 200);
  assert.ok(fetchSizes.includes(5));
});

test('a failure while the export is being written cuts the download instead of finishing the file', async () => {
  let rolledBack = false;
  const client = {
    release: () => undefined,
    query: async (sql: string) => {
      if (sql.startsWith('ROLLBACK')) rolledBack = true;
      if (sql.startsWith('FETCH')) throw new Error('connection lost');
      return { rows: [] };
    },
  };
  const pool = { connect: async () => client } as unknown as Pool;
  await withApi(pool, async (call) => {
    await assert.rejects(call('/api/data/export'));
  });
  assert.ok(rolledBack);
});

// #419: a column the file lacks is left out of the INSERT when it is nullable or has a default.
test('an old-shape file leaves its missing optional columns out of the INSERT and refuses a missing required one', async () => {
  const columnRows = dataTables.flatMap((table) => [
    { table: table.name, column: 'id', optional: false },
    { table: table.name, column: 'note', optional: true },
    { table: table.name, column: 'title', optional: false },
  ]);
  const statements: string[] = [];
  const client = {
    release: () => undefined,
    query: async (sql: string) => {
      statements.push(sql.replace(/\s+/g, ' '));
      return { rows: [], rowCount: 0 };
    },
  };
  const pool = {
    query: async () => ({ rows: columnRows }),
    connect: async () => client,
  } as unknown as Pool;
  const rows = (...records: Record<string, unknown>[]) => ({
    ...valid(),
    tables: { ...emptyTables(), skills: records },
  });
  await withApi(pool, async (call) => {
    const ok = await call('/api/data/import', {
      method: 'POST',
      body: rows({ id: 1, title: 'a' }, { id: 2, title: 'b' }),
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    const insert = statements.find((sql) => sql.startsWith('INSERT INTO skills'));
    assert.ok(
      insert?.startsWith(
        'INSERT INTO skills ("id", "title") OVERRIDING SYSTEM VALUE SELECT "id", "title" FROM',
      ),
    );

    const required = await call('/api/data/import', { method: 'POST', body: rows({ id: 1 }) });
    assert.equal(required.status, 400);
    assert.match(String(required.data['error']), /Table skills, row 1: missing column title/);

    const mixed = await call('/api/data/import', {
      method: 'POST',
      body: rows({ id: 1, title: 'a', note: 'n' }, { id: 2, title: 'b' }),
    });
    assert.equal(mixed.status, 400);
    assert.match(String(mixed.data['error']), /row 2: has different columns from row 1/);
  });
});

test('the import sends file rows a few at a time and other rows in large batches (#541)', async () => {
  const columnRows = dataTables.flatMap((table) => [
    { table: table.name, column: 'id', optional: false },
    { table: table.name, column: 'data', optional: true },
  ]);
  const batches = new Map<string, number[]>();
  const client = {
    release: () => undefined,
    query: async (sql: string, params: unknown[] = []) => {
      const table = /^\s*INSERT INTO (\w+)/.exec(sql)?.[1];
      if (table) {
        const count = (JSON.parse(String(params[0])) as unknown[]).length;
        batches.set(table, [...(batches.get(table) ?? []), count]);
      }
      return { rows: [], rowCount: 0 };
    },
  };
  const pool = {
    query: async () => ({ rows: columnRows }),
    connect: async () => client,
  } as unknown as Pool;
  const rows = (count: number, extra: object = {}) =>
    Array.from({ length: count }, (_, index) => ({ id: index + 1, ...extra }));
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/data/import', {
      method: 'POST',
      body: {
        ...valid(),
        tables: {
          ...emptyTables(),
          skills: rows(12),
          attachments: rows(12, { data: 'AAAA' }),
          application_forms: rows(6, { data: 'AAAA' }),
        },
      },
    });
    assert.equal(status, 200, JSON.stringify(data));
  });
  assert.deepEqual(batches.get('skills'), [12]);
  assert.deepEqual(batches.get('attachments'), [5, 5, 2]);
  assert.deepEqual(batches.get('application_forms'), [5, 1]);
});
