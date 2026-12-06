import type { Express } from 'express';
import type { Pool } from 'pg';
import type { ZodType } from 'zod/v4';

import { HttpError, parseId } from './standard/http.js';

// One definition of a simple entity (#360): its table and a map from each input key to its column. The SELECT list,
// the INSERT and the UPDATE are all built from that map, so a new column is added in one place, and the row type
// comes from the input type instead of `Record<string, unknown>`.

/**
 * A column name, or an object: `number` for a column that pg returns as a string and the API sends as a JSON number
 * (`numeric`); `insert` / `update` replace the plain placeholder with an SQL expression where `?` stands for the value
 * (`COALESCE(?, sort_order)` keeps the old value when the input has none).
 */
export type Field = string | { column: string; number?: true; insert?: string; update?: string };

export type Row<Input> = { id: number } & Input;

type Db = Pick<Pool, 'query'>;

/** The placeholder `$n`, or the expression with `?` replaced by it. */
const place = (expression: string | undefined, n: number) =>
  (expression ?? '?').replaceAll('?', `$${String(n)}`);

const columnOf = (field: Field) => (typeof field === 'string' ? field : field.column);

export function defineEntity<Input extends object>(config: {
  table: string;
  /** Shown in the 404 message, for example 'Education'. */
  label: string;
  /** Input key to column. Every key of the input type must be here, or the code does not compile. */
  fields: { [K in keyof Input & string]: Field };
  /** The UPDATE sets `updated_at = now()` (every table has it except the join tables). Default true. */
  touchUpdatedAt?: boolean;
  /** Columns that are read but never written, as full SELECT expressions (`cert_manager_id AS "certManagerId"`). */
  readOnlyColumns?: string[];
  /** Extra condition for the UPDATE (after `WHERE id = $1`); it may use the field placeholders `$2...` in field order. */
  updateWhere?: string;
  /** The error to throw when the UPDATE changed no row. Default: 404. Lets a refused update say why. */
  whenUpdateMissed?: (db: Db, id: number) => Promise<Error>;
}) {
  const { table, label } = config;
  const entries = Object.entries<Field>(config.fields);
  const keyList = entries.map(([key]) => key as keyof Input & string);

  // bigint and numeric arrive as strings from pg, so numbers are cast to float8 here.
  const columns = [
    'id',
    ...entries.map(([key, field]) => {
      const column = columnOf(field);
      if (typeof field !== 'string' && field.number) return `${column}::float8 AS "${key}"`;
      return column === key ? column : `${column} AS "${key}"`;
    }),
    ...(config.readOnlyColumns ?? []),
  ].join(', ');

  const values = (input: Input) => keyList.map((key) => input[key]);
  const notFound = () => new HttpError(404, `${label} not found`);

  return {
    table,
    columns,
    /** Rows in `orderBy` order; `limit` bounds the result for callers that need it (the AI tool). */
    async list(db: Db, orderBy: string, limit?: number) {
      const { rows } = await db.query<Row<Input>>(
        `SELECT ${columns} FROM ${table} ORDER BY ${orderBy}${limit === undefined ? '' : ' LIMIT $1'}`,
        limit === undefined ? [] : [limit],
      );
      return rows;
    },
    async get(db: Db, id: number) {
      const { rows } = await db.query<Row<Input>>(`SELECT ${columns} FROM ${table} WHERE id = $1`, [
        id,
      ]);
      if (!rows[0]) throw notFound();
      return rows[0];
    },
    async insert(db: Db, input: Input) {
      const names = entries.map(([, field]) => columnOf(field)).join(', ');
      const marks = entries
        .map(([, field], index) =>
          place(typeof field === 'string' ? undefined : field.insert, index + 1),
        )
        .join(', ');
      const { rows } = await db.query<Row<Input>>(
        `INSERT INTO ${table} (${names}) VALUES (${marks}) RETURNING ${columns}`,
        values(input),
      );
      return rows[0];
    },
    async update(db: Db, id: number, input: Input) {
      const sets = entries.map(
        ([, field], index) =>
          `${columnOf(field)} = ${place(typeof field === 'string' ? undefined : field.update, index + 2)}`,
      );
      if (config.touchUpdatedAt !== false) sets.push('updated_at = now()');
      const { rows } = await db.query<Row<Input>>(
        `UPDATE ${table} SET ${sets.join(', ')} WHERE id = $1${config.updateWhere ? ` AND ${config.updateWhere}` : ''} RETURNING ${columns}`,
        [id, ...values(input)],
      );
      if (!rows[0])
        throw config.whenUpdateMissed ? await config.whenUpdateMissed(db, id) : notFound();
      return rows[0];
    },
    async remove(db: Db, id: number) {
      const { rowCount } = await db.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
      if (rowCount === 0) throw notFound();
    },
  };
}

type Entity<Input extends object> = ReturnType<typeof defineEntity<Input>>;

/**
 * The five routes every simple entity has: `GET /api/<plural>` (answers `{ <plural>: rows }`), `GET`, `POST` (201),
 * `PUT` and `DELETE` (204) on `/api/<plural>/:id`, answering `{ <singular>: row }`. `order` is the list order.
 */
export function registerEntityRoutes<Input extends object>(
  app: Express,
  pool: Pool,
  config: {
    entity: Entity<Input>;
    input: ZodType<Input>;
    /** Names the entity in an invalid-id error and, unless `key` is given, the key of a single answer. */
    singular: string;
    /** The path `/api/<plural>` and, unless `listKey` is given, the key of the list answer. */
    plural: string;
    order: string;
    /** The key of a single row in the answers (default: `singular`), for example `brandingLink`. */
    key?: string;
    /** The key of the list answer (default: `plural`). */
    listKey?: string;
    /** Set false for an entity without `GET /:id` (branding links). */
    readOne?: boolean;
    /** Replaces the list answer `{ <plural>: rows }` (careers add the experience totals, skills their projects). */
    list?: (db: Pool) => Promise<object>;
    /** Replaces the single answer `{ <singular>: row }` of `GET /:id`; `row` is already loaded (404 handled). */
    one?: (row: Row<Input>, db: Pool) => Promise<unknown>;
    /** Wraps the INSERT and UPDATE, to turn a database refusal into a clearer error (skills: duplicate name). */
    guardWrite?: <T>(work: Promise<T>) => Promise<T>;
  },
) {
  const { entity, input, singular, plural, order } = config;
  const key = config.key ?? singular;
  const listKey = config.listKey ?? plural;
  const guard = config.guardWrite ?? (<T>(work: Promise<T>) => work);
  const base = `/api/${plural}`;

  app.get(base, async (_req, res) => {
    res.json(config.list ? await config.list(pool) : { [listKey]: await entity.list(pool, order) });
  });
  if (config.readOne !== false) {
    app.get(`${base}/:id`, async (req, res) => {
      const row = await entity.get(pool, parseId(req.params.id, singular));
      res.json({ [key]: config.one ? await config.one(row, pool) : row });
    });
  }
  app.post(base, async (req, res) => {
    res.status(201).json({ [key]: await guard(entity.insert(pool, input.parse(req.body))) });
  });
  app.put(`${base}/:id`, async (req, res) => {
    const id = parseId(req.params.id, singular);
    res.json({ [key]: await guard(entity.update(pool, id, input.parse(req.body))) });
  });
  app.delete(`${base}/:id`, async (req, res) => {
    await entity.remove(pool, parseId(req.params.id, singular));
    res.status(204).end();
  });
}
