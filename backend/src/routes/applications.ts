import type { Express } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import { withTransaction } from '../standard/db.js';
import { HttpError, parseId } from '../standard/http.js';
import {
  calendarDate,
  objectBodyError,
  oneOfError,
  optionalLink,
  optionalText,
  requiredText,
} from './shared.js';

// The hiring stages, in the order the list shows them (issues #36, #229): the ones still going first, then the ended
// ones. `closed` of the first version became `rejected` (migration 013). `considering` (#440) is a posting on the
// shortlist that is not applied for yet, so it comes before `drafting`.
const statuses = [
  'considering',
  'drafting',
  'submitted',
  'document_passed',
  'first_interview',
  'second_interview',
  'offer',
  'rejected',
  'withdrawn',
] as const;

// The posting columns of #440. Every one is optional: a body without it (the application form) leaves the stored
// value alone on a save, and a new row gets the database default. `null` clears a nullable one.
const maybeText = (label: string, max: number) =>
  z
    .string({ error: `${label} must be text` })
    .trim()
    .max(max, `${label} must be at most ${String(max)} characters`)
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value));

const maybeCount = (label: string, max: number) => {
  const message = `${label} must be a whole number from 0 to ${String(max)}`;
  return z
    .number({ error: message })
    .refine((value) => Number.isInteger(value) && value >= 0 && value <= max, message)
    .nullable()
    .optional();
};

const pick = <const T extends readonly [string, ...string[]]>(label: string, values: T) =>
  z.enum(values, { error: oneOfError(label, values) });

const companySizes = ['large', 'mid_sized', 'small', 'unknown'] as const;
const watchKinds = ['interest', 'similar'] as const;
const fitLevels = ['high', 'medium', 'low_to_medium', 'entry_level', 'unverified'] as const;
const deadlineKinds = ['date', 'rolling', 'check_posting'] as const;
const testStatuses = ['none', 'has_test', 'unknown'] as const;
const postingSources = ['wanted', 'jobkorea', 'company_site', 'headhunter', 'other'] as const;

// Trimmed, blank entries dropped, a repeated name (any case) kept once in its first spelling.
const technologyList = z
  .array(
    z
      .string({ error: 'Technologies must be a list of text' })
      .trim()
      .max(50, 'Each technology must be at most 50 characters'),
    { error: 'Technologies must be a list of text' },
  )
  .max(30, 'Technologies must have at most 30 items')
  .optional()
  .transform((items) => {
    if (!items) return items;
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = item.toLowerCase();
      if (item === '' || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

const postingFields = {
  companyGroup: maybeText('Company group', 100),
  companySize: pick('Company size', companySizes).optional(),
  companyKind: maybeText('Company kind', 50),
  watch: pick('Watch', watchKinds).nullable().optional(),
  fit: pick('Fit', fitLevels).nullable().optional(),
  deadlineKind: pick('Deadline kind', deadlineKinds).optional(),
  // The time of day on the deadline date, Asia/Seoul. No time means the deadline day itself.
  deadlineTime: z
    .string({ error: 'Deadline time must be a time in HH:MM format' })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Deadline time must be a time in HH:MM format')
    .nullable()
    .optional(),
  selectionProcess: maybeText('Selection process', 500),
  testStatus: pick('Test', testStatuses).optional(),
  experience: maybeText('Experience', 200),
  minYears: maybeCount('Minimum years', 60),
  maxYears: maybeCount('Maximum years', 60),
  duties: maybeText('Duties', 2000),
  technologies: technologyList,
  location: maybeText('Location', 200),
  salary: maybeText('Salary', 200),
  salaryMin: maybeCount('Minimum salary', 1_000_000),
  salaryMax: maybeCount('Maximum salary', 1_000_000),
  salaryTag: maybeText('Salary tag', 100),
  source: pick('Source', postingSources).optional(),
};

/** Input key to column for the posting fields; the base fields below are always written. */
const postingColumns: Record<keyof typeof postingFields, string> = {
  companyGroup: 'company_group',
  companySize: 'company_size',
  companyKind: 'company_kind',
  watch: 'watch',
  fit: 'fit',
  deadlineKind: 'deadline_kind',
  deadlineTime: 'deadline_time',
  selectionProcess: 'selection_process',
  testStatus: 'test_status',
  experience: 'experience',
  minYears: 'min_years',
  maxYears: 'max_years',
  duties: 'duties',
  technologies: 'technologies',
  location: 'location',
  salary: 'salary',
  salaryMin: 'salary_min',
  salaryMax: 'salary_max',
  salaryTag: 'salary_tag',
  source: 'source',
};

/** The fields without the cross-field rules, so a caller can pick some of them (`pick` and `omit` refuse refinements). */
export const applicationFields = z.object(
  {
    companyName: requiredText('Company name', 100),
    position: optionalText('Position', 100),
    postingUrl: optionalLink('Job posting link'),
    // No deadline stays NULL. A deadline already past is still stored: it is a past application.
    deadline: calendarDate('Deadline').nullable().default(null),
    status: z.enum(statuses, {
      error: oneOfError('Application status', statuses),
    }),
    memo: optionalText('Notes', 2000),
    ...postingFields,
  },
  objectBodyError,
);

export const applicationInput = applicationFields.superRefine((input, ctx) => {
  if (input.minYears != null && input.maxYears != null && input.minYears > input.maxYears) {
    ctx.addIssue({
      code: 'custom',
      path: ['maxYears'],
      message: 'Maximum years cannot be less than the minimum years',
    });
  }
  if (input.salaryMin != null && input.salaryMax != null && input.salaryMin > input.salaryMax) {
    ctx.addIssue({
      code: 'custom',
      path: ['salaryMax'],
      message: 'Maximum salary cannot be less than the minimum salary',
    });
  }
  if (input.deadlineKind && input.deadlineKind !== 'date') {
    if (input.deadline !== null || (input.deadlineTime ?? null) !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadline'],
        message: 'A rolling or check-posting deadline cannot have a date or time',
      });
    }
  }
  if ((input.deadlineTime ?? null) !== null && input.deadline === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['deadlineTime'],
      message: 'Deadline time needs a deadline date',
    });
  }
});

type ApplicationRow = { id: number } & Record<string, unknown>;

const postingSelect = Object.entries(postingColumns)
  .map(([key, column]) =>
    key === 'deadlineTime'
      ? `to_char(deadline_time, 'HH24:MI') AS "deadlineTime"`
      : column === key
        ? column
        : `${column} AS "${key}"`,
  )
  .join(', ');

const columns = `id, company_name AS "companyName", position,
  posting_url AS "postingUrl", deadline, status, memo, ${postingSelect}`;

/** The posting fields the body carried, as columns and values; a field the body left out is not touched. */
function providedPostingFields(input: Record<string, unknown>) {
  return Object.entries(postingColumns).flatMap(([key, column]) =>
    input[key] === undefined ? [] : [{ column, value: input[key] }],
  );
}

const constraintMessages: Record<string, string> = {
  applications_deadline_rule: 'A rolling or check-posting deadline cannot have a date or time',
  applications_deadline_time_rule: 'Deadline time needs a deadline date',
  applications_years_order: 'Maximum years cannot be less than the minimum years',
  applications_salary_order: 'Maximum salary cannot be less than the minimum salary',
};

/** The database refused a posting rule the API could not check alone (a save that sends one half of a pair). */
async function explainRefusal<T>(work: Promise<T>) {
  try {
    return await work;
  } catch (error) {
    const { code, constraint } = error as { code?: unknown; constraint?: unknown };
    if (code === '23505' && constraint === 'applications_posting_url_key') {
      throw new HttpError(409, 'An application with this posting link already exists');
    }
    const message = typeof constraint === 'string' ? constraintMessages[constraint] : undefined;
    if (code === '23514' && message) throw new HttpError(400, message);
    throw error;
  }
}

const notFoundError = () => new HttpError(404, 'Application not found');

/** Adds an application and the first row of its status history, in the caller's transaction. */
export async function insertApplication(
  client: Pick<PoolClient, 'query'>,
  input: Partial<z.output<typeof applicationInput>> &
    Pick<
      z.output<typeof applicationInput>,
      'companyName' | 'position' | 'postingUrl' | 'deadline' | 'status' | 'memo'
    >,
) {
  const extra = providedPostingFields(input);
  const names = ['company_name', 'position', 'posting_url', 'deadline', 'status', 'memo'].concat(
    extra.map((field) => field.column),
  );
  const { rows } = await explainRefusal(
    client.query<ApplicationRow>(
      `INSERT INTO applications (${names.join(', ')})
       VALUES (${names.map((_, index) => `$${String(index + 1)}`).join(', ')})
       RETURNING ${columns}`,
      [
        input.companyName,
        input.position,
        input.postingUrl,
        input.deadline,
        input.status,
        input.memo,
        ...extra.map((field) => field.value),
      ],
    ),
  );
  const row = rows[0];
  if (!row) throw new Error('INSERT INTO applications returned no row');
  // The first row of the history: the stage the application started in.
  await client.query(
    `INSERT INTO application_status_history (application_id, from_status, status)
     VALUES ($1, NULL, $2)`,
    [row.id, input.status],
  );
  return row;
}

/** The application saved for this posting link, if any: saving the same posting twice adds nothing. */
export async function findApplicationByPosting(client: Pick<PoolClient, 'query'>, url: string) {
  const { rows } = await client.query<ApplicationRow>(
    `SELECT ${columns} FROM applications WHERE posting_url = $1 ORDER BY id LIMIT 1`,
    [url],
  );
  return rows[0] ?? null;
}

export function registerApplicationRoutes(app: Express, pool: Pool, today: () => string) {
  app.get('/api/applications', async (_req, res) => {
    // Status in the fixed order above. Inside drafting, a deadline already past (before today in
    // the service time zone; due today is not past, #83) goes after the rest, no deadline included.
    // Then the nearest deadline (none last), then the one added last.
    const { rows } = await pool.query<ApplicationRow>(
      `SELECT ${columns} FROM applications
       ORDER BY array_position($1::text[], status),
         COALESCE(status = 'drafting' AND deadline < $2::date, false),
         deadline ASC NULLS LAST, applications.id DESC`,
      [statuses, today()],
    );
    res.json({ applications: rows });
  });

  app.get('/api/applications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const { rows } = await pool.query<ApplicationRow>(
      `SELECT ${columns} FROM applications WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) throw notFoundError();
    res.json({ application: rows[0] });
  });

  app.post('/api/applications', async (req, res) => {
    const input = applicationInput.parse(req.body);
    const created = await withTransaction<ApplicationRow, PoolClient>(pool, (client) =>
      insertApplication(client, input),
    );
    res.status(201).json({ application: created });
  });

  app.put('/api/applications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const input = applicationInput.parse(req.body);
    const updated = await withTransaction<ApplicationRow, PoolClient>(pool, async (client) => {
      // The row lock makes two saves of the same application run one after another, so each change
      // is compared with the status the previous one left.
      const current = await client.query<{ status: string }>(
        'SELECT status FROM applications WHERE id = $1 FOR UPDATE',
        [id],
      );
      const before = current.rows[0];
      if (!before) throw notFoundError();
      // A posting field the body does not carry keeps its stored value (the application form sends only the base fields).
      const extra = providedPostingFields(input);
      const { rows } = await explainRefusal(
        client.query<ApplicationRow>(
          `UPDATE applications
           SET company_name = $2, position = $3, posting_url = $4, deadline = $5, status = $6,
               memo = $7${extra.map((field, index) => `, ${field.column} = $${String(index + 8)}`).join('')},
               updated_at = now()
           WHERE id = $1
           RETURNING ${columns}`,
          [
            id,
            input.companyName,
            input.position,
            input.postingUrl,
            input.deadline,
            input.status,
            input.memo,
            ...extra.map((field) => field.value),
          ],
        ),
      );
      // One history row for a real change of stage; saving other fields writes none.
      const row = rows[0];
      if (!row) throw notFoundError();
      if (before.status !== input.status) {
        await client.query(
          `INSERT INTO application_status_history (application_id, from_status, status)
           VALUES ($1, $2, $3)`,
          [id, before.status, input.status],
        );
      }
      return row;
    });
    res.json({ application: updated });
  });

  // The stage changes of one application, oldest first, each with its day in the service time zone.
  app.get('/api/applications/:id/status-history', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const found = await pool.query('SELECT 1 FROM applications WHERE id = $1', [id]);
    if (found.rowCount === 0) throw notFoundError();
    const { rows } = await pool.query(
      `SELECT id, from_status AS "fromStatus", status,
              to_char(changed_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS date
       FROM application_status_history
       WHERE application_id = $1
       ORDER BY changed_at, id`,
      [id],
    );
    res.json({ history: rows });
  });

  // What goes with the application when it is deleted: every table with ON DELETE CASCADE on it (#532). Uploaded forms
  // and company themes only lose their link, so they are not counted. The status history always goes.
  app.get('/api/applications/:id/delete-summary', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const { rows } = await pool.query(
      `SELECT
         (SELECT count(*)::int FROM cover_letter_questions WHERE application_id = a.id) AS questions,
         (SELECT count(*)::int FROM interviews WHERE application_id = a.id) AS interviews,
         EXISTS (SELECT 1 FROM application_tailoring WHERE application_id = a.id) AS requirements,
         (SELECT count(*)::int FROM application_resume_variants WHERE application_id = a.id)
           AS "resumeVersions",
         (SELECT count(*)::int FROM application_projects WHERE application_id = a.id)
           AS "highlightedProjects"
       FROM applications a WHERE a.id = $1`,
      [id],
    );
    if (!rows[0]) throw notFoundError();
    res.json({ summary: rows[0] });
  });

  app.delete('/api/applications/:id', async (req, res) => {
    const id = parseId(req.params.id, 'application');
    const { rowCount } = await pool.query('DELETE FROM applications WHERE id = $1', [id]);
    if (rowCount === 0) throw notFoundError();
    res.status(204).end();
  });
}
