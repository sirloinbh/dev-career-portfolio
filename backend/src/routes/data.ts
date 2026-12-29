import { once } from 'node:events';

import type { Express, Response } from 'express';
import express from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import { checkReferences, remapIds } from '../data-ids.js';
import { HttpError } from '../standard/http.js';
import { exportLevel, levelBackup, restoreLevel } from '../standard/level.js';
import { currentIsOwner } from '../user-scope.js';

// Export and import of every record as one JSON file (#222). The format is in docs/data-format.md.

export const exportFormat = 'dev-career-portfolio-export';
export const exportVersion = 1;
export const importPath = '/api/data/import';

// The signed-in user of this connection: the id the request's pool set (app.user_id), or 'local' like the default of
// every user_id column (#353). The export and the import name it themselves, so they never depend on row-level
// security alone.
const currentUser = "coalesce(nullif(current_setting('app.user_id', true), ''), 'local')";

// Every table that holds the user's records, in an order where a table comes after the tables it points
// to (projects.career_id -> careers, project_skills -> projects and skills, cover_letter_questions, interviews, application_status_history and application_projects -> applications and projects). A new
// table must be added here; the integration test fails until it is (or until it is listed as skipped).
export const dataTables = [
  { name: 'app_settings', order: 'key', identity: false },
  { name: 'educations', order: 'id', identity: true },
  { name: 'careers', order: 'id', identity: true },
  { name: 'projects', order: 'id', identity: true },
  { name: 'skills', order: 'id', identity: true },
  { name: 'certifications', order: 'id', identity: true },
  { name: 'applications', order: 'id', identity: true },
  { name: 'interviews', order: 'id', identity: true },
  { name: 'cover_letter_questions', order: 'id', identity: true },
  { name: 'application_status_history', order: 'id', identity: true },
  { name: 'project_skills', order: 'project_id, skill_id', identity: false },
  { name: 'application_projects', order: 'application_id, project_id', identity: false },
  // After certifications and projects. Its bytes travel as base64 text (#227, see binaryColumns).
  { name: 'attachments', order: 'id', identity: true },
  // After applications. Its file bytes travel as base64 text too (#301).
  { name: 'application_forms', order: 'id', identity: true },
  // After application_forms (#304).
  { name: 'resume_drafts', order: 'id', identity: true },
  { name: 'branding_links', order: 'id', identity: true },
  // Search notes (#442); the follow-ups come after the notes they belong to.
  { name: 'search_notes', order: 'id', identity: true },
  { name: 'search_note_follow_ups', order: 'id', identity: true },
  // Company themes (#464); after applications, which a theme may point at.
  { name: 'company_themes', order: 'id', identity: true },
  // Posting requirements per application (#459), after applications.
  { name: 'application_tailoring', order: 'id', identity: true },
  // Tailored resume variants per application (#460), after applications.
  { name: 'application_resume_variants', order: 'id', identity: true },
] as const;

// bytea columns. to_jsonb would write them as "\\x..." hex; the file carries base64 instead, which is the common
// text form for bytes and a third smaller.
const binaryColumns: Record<string, string> = { attachments: 'data', application_forms: 'data' };

// Tables that are not records of the user: the audit log is history of tool calls, and
// schema_migrations belongs to the migration runner. Neither is exported or replaced.
// The Level menu tables (#343) are not in `tables` either: that object requires every table key, so adding them would
// make every export file made before them unreadable. Their data travels in the optional top-level `level` section
// instead (#345), so the file version stays 1.
export const skippedTables = [
  'audit_log',
  'schema_migrations',
  'share_links',
  'goal_settings',
  'goal_metrics',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
  'goal_links',
  // #493: each person's own time zone and currency; a preference, not a record, so it stays out of the file.
  'user_settings',
] as const;

const cell = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const row = z.record(z.string(), z.union([cell, z.array(cell)]), {
  error: 'Every row must be an object',
});
const rows = z.array(row, { error: 'Every table must be a list of rows' });

// Tables added after the first export format. A file made before them has no key for them, so the key may be missing:
// the import then leaves the table empty, which is what that backup held (#448). Add a new table here in the PR that adds it.
const tablesAddedLater: readonly string[] = [
  'search_notes',
  'search_note_follow_ups',
  'company_themes',
  'application_tailoring',
  'application_resume_variants',
];

const tableShape = Object.fromEntries(
  dataTables.map((table) => [
    table.name,
    tablesAddedLater.includes(table.name) ? rows.optional() : rows,
  ]),
);

export const importFile = z.object(
  {
    format: z.literal(exportFormat, { error: 'This file is not a Dev Career Portfolio export' }),
    version: z.literal(exportVersion, {
      error: `Unsupported export version: this app reads version ${String(exportVersion)}`,
    }),
    exportedAt: z.string({ error: 'The file has no export date' }),
    tables: z.strictObject(tableShape, {
      error: 'The file has a table this app does not know, or has no tables',
    }),
    // The Level data (#345). Optional, so a file made before it still loads and leaves the Level tables unchanged.
    level: levelBackup.optional(),
  },
  { error: 'This file is not a Dev Career Portfolio export' },
);

type Rows = Record<string, unknown>[];

// Columns that no longer exist. An export made before they were dropped still carries them; the import ignores them
// instead of refusing the whole file (projects.technologies, dropped in #332). Every row belongs to the user who imports
// it, so a file's own user_id is ignored too (#353).
const retiredColumns: Record<string, readonly string[]> = Object.fromEntries([
  ...dataTables.map((table) => [table.name, ['user_id']] as const),
  ['projects', ['technologies', 'user_id']] as const,
]);

/** The tables without the retired columns, so an older export file imports. The input is not changed. */
export function withoutRetiredColumns(
  tables: Record<string, Rows | undefined>,
): Record<string, Rows> {
  return Object.fromEntries(
    Object.entries(tables).map(([name, listed]) => {
      // A table the file does not have (one of tablesAddedLater) is an empty list.
      const records = listed ?? [];
      const retired = retiredColumns[name];
      if (!retired) return [name, records];
      return [
        name,
        records.map((record) =>
          Object.fromEntries(Object.entries(record).filter(([key]) => !retired.includes(key))),
        ),
      ];
    }),
  );
}

// Rows per FETCH and per INSERT. A table with files holds up to 5 MB (6.7 MB as base64) per row, so it reads few rows at a time:
// the peak is about one batch (5 x 6.7 MB = 34 MB for files, 200 small rows for the rest).
const exportBatchSize = 200;
const importBatchSize = 500;
const binaryBatchSize = 5;

/** Writes one chunk and waits for the socket to drain, so a slow client never makes the server buffer the file. */
async function write(res: Response, chunk: string) {
  if (res.write(chunk)) return;
  // A client that leaves never drains, so stop waiting when the connection closes and end the export.
  const ac = new AbortController();
  const closed = once(res, 'close', { signal: ac.signal }).then(() => {
    throw new Error('The client closed the connection during the export');
  });
  try {
    const drained = once(res, 'drain', { signal: ac.signal });
    drained.catch(() => undefined); // an AbortError after the close wins the race is not an error
    await Promise.race([drained, closed]);
  } finally {
    ac.abort();
    closed.catch(() => undefined);
  }
}

/**
 * Streams the export file (#359). Each table is read through a SQL cursor in small batches and every row is written as
 * soon as it arrives, so memory stays near one batch instead of the whole file. The bytes are the same JSON as before
 * (version 1), and the REPEATABLE READ snapshot still makes every table come from one moment.
 */
async function streamExport(pool: Pool, res: Response) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    res.status(200).type('application/json');
    await write(
      res,
      `{"format":${JSON.stringify(exportFormat)},"version":${String(exportVersion)},"exportedAt":${JSON.stringify(new Date().toISOString())},"tables":{`,
    );
    let firstTable = true;
    for (const table of dataTables) {
      const binary = binaryColumns[table.name];
      const record = binary
        ? `(to_jsonb(t) - 'user_id') || jsonb_build_object('${binary}', translate(encode(t.${binary}, 'base64'), E'\\n', ''))`
        : "to_jsonb(t) - 'user_id'";
      await client.query(
        `DECLARE export_cursor NO SCROLL CURSOR FOR
         SELECT ${record} AS record FROM ${table.name} t WHERE t.user_id = ${currentUser} ORDER BY ${table.order}`,
      );
      await write(res, `${firstTable ? '' : ','}${JSON.stringify(table.name)}:[`);
      firstTable = false;
      let firstRow = true;
      for (;;) {
        const { rows: batch } = await client.query<{ record: unknown }>(
          `FETCH ${String(binary ? binaryBatchSize : exportBatchSize)} FROM export_cursor`,
        );
        if (batch.length === 0) break;
        await write(
          res,
          (firstRow ? '' : ',') + batch.map((item) => JSON.stringify(item.record)).join(','),
        );
        firstRow = false;
      }
      await client.query('CLOSE export_cursor');
      await write(res, ']');
    }
    // The Level menu tables are the owner's alone (#353); another user's file has no Level section.
    const level = currentIsOwner() ? await exportLevel(client) : undefined;
    await client.query('COMMIT');
    await write(res, level ? `},"level":${JSON.stringify(level)}}` : '}}');
    res.end();
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    // Once the first bytes are sent the status cannot change; cutting the connection makes the download fail
    // instead of looking like a complete file.
    if (res.headersSent) res.destroy();
    else throw error;
  } finally {
    client.release();
  }
}

/**
 * Refuses a table whose rows have a column the database does not have, or lack a NOT NULL column that has no default.
 * A column that is nullable or has a default may be missing (a backup made before the column was added, #419). The
 * result lists, for each table with such a gap, the columns the file does have, so the import leaves the rest out
 * of the INSERT and the database fills them with NULL or the default.
 */
async function checkColumns(pool: Pool, tables: Record<string, Rows>) {
  const { rows: columns } = await pool.query<{ table: string; column: string; optional: boolean }>(
    `SELECT table_name AS "table", column_name AS "column",
            (is_nullable = 'YES' OR column_default IS NOT NULL) AS optional
     FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name::text = ANY($1::text[])
     ORDER BY table_name, ordinal_position`,
    [dataTables.map((table) => table.name)],
  );
  const known = new Map<string, Map<string, boolean>>();
  for (const { table, column, optional } of columns) {
    known.set(table, (known.get(table) ?? new Map()).set(column, optional));
  }
  const insertColumns = new Map<string, string[]>();
  for (const table of dataTables) {
    const expected = known.get(table.name) ?? new Map<string, boolean>();
    let firstMissing = '';
    (tables[table.name] ?? []).forEach((record, index) => {
      const row = `Table ${table.name}, row ${String(index + 1)}`;
      for (const column of Object.keys(record)) {
        if (!expected.has(column)) {
          throw new HttpError(400, `Table ${table.name}: unknown column ${column}`);
        }
      }
      const missing = [...expected.keys()].filter((column) => !(column in record));
      for (const column of missing) {
        if (!expected.get(column)) throw new HttpError(400, `${row}: missing column ${column}`);
      }
      // One INSERT covers a whole table, so every row must leave out the same columns.
      if (index === 0) firstMissing = missing.join(',');
      else if (missing.join(',') !== firstMissing) {
        throw new HttpError(400, `${row}: has different columns from row 1`);
      }
      if (index === 0 && missing.length > 0) {
        insertColumns.set(
          table.name,
          [...expected.keys()].filter((column) => column in record),
        );
      }
    });
  }
  return insertColumns;
}

const base64Text = /^[A-Za-z0-9+/]*={0,2}$/;

/** Turns a bytea column's base64 text into the hex form jsonb_populate_recordset reads. */
function fromBase64(table: string, records: Rows, offset = 0): Rows {
  const column = binaryColumns[table];
  if (!column) return records;
  return records.map((record, index) => {
    const raw = record[column];
    // PostgreSQL's encode() breaks base64 into 76-character lines, so files exported before #359 carry newlines; they
    // are not part of the data, so they are dropped before the check.
    const value = typeof raw === 'string' ? raw.replace(/[\r\n]/g, '') : raw;
    // Base64 text has a length that is a multiple of 4 (padded); Buffer.from alone would skip bad characters.
    if (typeof value !== 'string' || value.length % 4 !== 0 || !base64Text.test(value)) {
      throw new HttpError(
        400,
        `Table ${table}, row ${String(offset + index + 1)}: ${column} must be base64 text`,
      );
    }
    return { ...record, [column]: `\\x${Buffer.from(value, 'base64').toString('hex')}` };
  });
}

/** A new id from the table's own sequence for every row in the file (#509). */
async function allocateIds(client: PoolClient, tables: Record<string, Rows>) {
  const newIds = new Map<string, Map<string, number>>();
  for (const table of dataTables) {
    if (!table.identity) continue;
    const old = [...new Set((tables[table.name] ?? []).map((record) => String(record['id'])))];
    const { rows: fresh } = await client.query<{ id: string }>(
      `SELECT nextval(pg_get_serial_sequence('${table.name}', 'id')) AS id FROM generate_series(1, $1::int)`,
      [old.length],
    );
    newIds.set(table.name, new Map(old.map((id, index) => [id, Number(fresh[index]?.id)])));
  }
  return newIds;
}

async function replaceAll(
  pool: Pool,
  fileTables: Record<string, Rows>,
  insertColumns: Map<string, string[]>,
  level: z.output<typeof levelBackup> | undefined,
) {
  const client = await pool.connect();
  let current = '';
  try {
    await client.query('BEGIN');
    // A share link names records by id, and the file's ids may be other records, so this user's links are turned off
    // with the replace (#518). share_links itself is not replaced.
    const { rowCount: revoked } = await client.query(
      `UPDATE share_links SET revoked_at = now() WHERE user_id = ${currentUser} AND revoked_at IS NULL`,
    );
    // Replace, never merge: this user's rows are removed first (children before the tables they point to). Other users'
    // rows stay (#353). The owner's rows keep the ids of the file; another user's get new ones (#509).
    const owner = currentIsOwner();
    const tables = owner ? fileTables : remapIds(fileTables, await allocateIds(client, fileTables));
    for (const table of [...dataTables].reverse()) {
      await client.query(`DELETE FROM ${table.name} WHERE user_id = ${currentUser}`);
    }
    const imported: Record<string, number> = {};
    for (const table of dataTables) {
      current = table.name;
      const all = tables[table.name] ?? [];
      imported[table.name] = all.length;
      // Batches keep each statement's JSON text small instead of serialising a whole table at once (#359).
      // File rows go a few at a time: one statement with every file would run into the statement timeout (#541).
      const batchSize = binaryColumns[table.name] ? binaryBatchSize : importBatchSize;
      for (let start = 0; start < all.length; start += batchSize) {
        const records = fromBase64(table.name, all.slice(start, start + batchSize), start);
        // jsonb_populate_recordset turns each JSON value into the column's own type, and the
        // table's constraints decide whether the row is accepted.
        // A table whose rows lack a nullable or defaulted column names the columns the file has, so the others
        // take their default instead of NULL (#419).
        const named = insertColumns.get(table.name)?.map((column) => `"${column}"`);
        const list = named ? ` (${named.join(', ')})` : '';
        await client.query(
          `INSERT INTO ${table.name}${list} OVERRIDING SYSTEM VALUE
           SELECT ${named ? named.join(', ') : '*'} FROM jsonb_populate_recordset(null::${table.name}, $1::jsonb)`,
          [JSON.stringify(records)],
        );
      }
      // New ids came from the sequence itself, so only the owner's kept ids can be ahead of it.
      if (table.identity && owner) {
        // Raise the sequence to the file's highest id, never lower it: another user's rows may hold higher ids that
        // this user cannot see (#353).
        const { rows: named } = await client.query<{ name: string }>(
          `SELECT pg_get_serial_sequence('${table.name}', 'id') AS name`,
        );
        await client.query(
          `SELECT setval($1::regclass, m) FROM (SELECT max(id) AS m FROM ${table.name}) top
           WHERE m IS NOT NULL AND m >= coalesce((SELECT last_value FROM pg_sequences WHERE quote_ident(schemaname) || '.' || quote_ident(sequencename) = $2::text), 0)`,
          [named[0]?.name, named[0]?.name],
        );
      }
    }
    // The Level tables are the owner's alone (#353): another user's file leaves them as they are.
    if (level && owner) {
      // Inside the same transaction, so a refused Level row rolls back the data tables too. replace: the file's Level
      // data takes the place of the current one (#345).
      current = 'level';
      await restoreLevel(client, level, 'replace');
    }
    await client.query('COMMIT');
    return { imported, revokedShareLinks: revoked ?? 0 };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    const { code, constraint } = error as { code?: unknown; constraint?: unknown };
    // Class 22 (bad value) and 23 (constraint) come from the file's data, not from the server.
    if (typeof code === 'string' && (code.startsWith('22') || code.startsWith('23'))) {
      const detail = typeof constraint === 'string' ? ` (${constraint})` : '';
      throw new HttpError(400, `Table ${current} has a row the database refuses${detail}`);
    }
    throw error;
  } finally {
    client.release();
  }
}

export function registerDataTransferRoutes(app: Express, pool: Pool) {
  app.get('/api/data/export', async (_req, res) => {
    await streamExport(pool, res);
  });

  // A whole export is bigger than the 256 kB every other route accepts, so this route has its own
  // limit. app.ts leaves this path out of the shared parser, and the sign-in check runs before this.
  // Settings warns when an export is larger than this limit (`importLimitBytes` in frontend/src/settings-data.ts).
  app.post(importPath, express.json({ limit: '100mb' }), async (req, res) => {
    const file = importFile.parse(req.body);
    const tables = withoutRetiredColumns(file.tables);
    const insertColumns = await checkColumns(pool, tables);
    checkReferences(tables);
    res.json(await replaceAll(pool, tables, insertColumns, file.level));
  });
}
