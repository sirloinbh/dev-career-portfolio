import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { defineEntity } from '../entity.js';
import { HttpError, parseId } from '../standard/http.js';
import {
  calendarDate,
  objectBodyError,
  oneOfError,
  optionalLink,
  optionalText,
  requiredText,
} from './shared.js';

// The values come from the shortlist spreadsheet (#439); the screens show the English names.
export const companySizes = ['large', 'mid_sized', 'small', 'unknown'] as const;
export const watchKinds = ['interest', 'similar'] as const;
export const fitLevels = ['high', 'medium', 'low_to_medium', 'entry_level', 'unverified'] as const;
export const deadlineKinds = ['date', 'rolling', 'check_posting'] as const;
export const testStatuses = ['none', 'has_test', 'unknown'] as const;
export const postingSources = [
  'wanted',
  'jobkorea',
  'company_site',
  'headhunter',
  'other',
] as const;
export const postingStatuses = ['considering', 'skipped'] as const;

const enumOf = <const T extends readonly [string, ...string[]]>(label: string, values: T) =>
  z.enum(values, { error: oneOfError(label, values) });

const optionalCount = (label: string, max: number) => {
  const message = `${label} must be a whole number from 0 to ${String(max)}`;
  return z
    .number({ error: message })
    .refine((value) => Number.isInteger(value) && value >= 0 && value <= max, message)
    .nullable()
    .default(null);
};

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
  .default([])
  .transform((items) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = item.toLowerCase();
      if (item === '' || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

const timeOfDay = z
  .string({ error: 'Deadline time must be a time in HH:MM format' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Deadline time must be a time in HH:MM format')
  .nullable()
  .default(null);

export const jobPostingInput = z
  .object(
    {
      company: requiredText('Company', 100),
      companyGroup: optionalText('Company group', 100),
      position: requiredText('Position', 100),
      companySize: enumOf('Company size', companySizes).default('unknown'),
      companyKind: optionalText('Company kind', 50),
      watch: enumOf('Watch', watchKinds).nullable().default(null),
      fit: enumOf('Fit', fitLevels).nullable().default(null),
      deadlineKind: enumOf('Deadline kind', deadlineKinds).default('check_posting'),
      // The day and the optional time are Asia/Seoul wall-clock values; no time means the day starts at 00:00.
      deadlineDate: calendarDate('Deadline date').nullable().default(null),
      deadlineTime: timeOfDay,
      selectionProcess: optionalText('Selection process', 500),
      testStatus: enumOf('Test', testStatuses).default('unknown'),
      experience: optionalText('Experience', 200),
      minYears: optionalCount('Minimum years', 60),
      maxYears: optionalCount('Maximum years', 60),
      duties: optionalText('Duties', 2000),
      technologies: technologyList,
      memo: optionalText('Notes', 2000),
      location: optionalText('Location', 200),
      salary: optionalText('Salary', 200),
      salaryMin: optionalCount('Minimum salary', 1_000_000),
      salaryMax: optionalCount('Maximum salary', 1_000_000),
      salaryTag: optionalText('Salary tag', 100),
      source: enumOf('Source', postingSources).default('other'),
      postingUrl: optionalLink('Posting link'),
      status: enumOf('Status', postingStatuses).default('considering'),
    },
    objectBodyError,
  )
  .superRefine((input, ctx) => {
    if (input.deadlineKind === 'date') {
      if (input.deadlineDate === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['deadlineDate'],
          message: 'Deadline date is required when the deadline kind is date',
        });
      }
    } else if (input.deadlineDate !== null || input.deadlineTime !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadlineDate'],
        message: 'Deadline date and time can be set only when the deadline kind is date',
      });
    }
    if (
      input.deadlineTime !== null &&
      input.deadlineDate === null &&
      input.deadlineKind === 'date'
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadlineTime'],
        message: 'Deadline time needs a deadline date',
      });
    }
    if (input.minYears !== null && input.maxYears !== null && input.minYears > input.maxYears) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxYears'],
        message: 'Maximum years cannot be less than the minimum years',
      });
    }
    if (input.salaryMin !== null && input.salaryMax !== null && input.salaryMin > input.salaryMax) {
      ctx.addIssue({
        code: 'custom',
        path: ['salaryMax'],
        message: 'Maximum salary cannot be less than the minimum salary',
      });
    }
  });

type JobPostingInput = z.output<typeof jobPostingInput>;

// The table stores one moment; the entity writes it as `deadlineAt` and the answer shows the Seoul day and time.
type Stored = Omit<JobPostingInput, 'deadlineDate' | 'deadlineTime'> & {
  deadlineAt: string | null;
};

const seoulDay = `to_char(deadline_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD')`;
const seoulTime = `to_char(deadline_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI')`;

const jobPosting = defineEntity<Stored>({
  table: 'job_postings',
  label: 'Job posting',
  fields: {
    company: 'company',
    companyGroup: 'company_group',
    position: 'position',
    companySize: 'company_size',
    companyKind: 'company_kind',
    watch: 'watch',
    fit: 'fit',
    deadlineKind: 'deadline_kind',
    deadlineAt: 'deadline_at',
    selectionProcess: 'selection_process',
    testStatus: 'test_status',
    experience: 'experience',
    minYears: 'min_years',
    maxYears: 'max_years',
    duties: 'duties',
    technologies: 'technologies',
    memo: 'memo',
    location: 'location',
    salary: 'salary',
    salaryMin: 'salary_min',
    salaryMax: 'salary_max',
    salaryTag: 'salary_tag',
    source: 'source',
    postingUrl: 'posting_url',
    status: 'status',
  },
  readOnlyColumns: [
    `${seoulDay} AS "deadlineDate"`,
    // 00:00 is the day itself: a posting without a time has no time on screen.
    `CASE WHEN ${seoulTime} = '00:00' THEN NULL ELSE ${seoulTime} END AS "deadlineTime"`,
  ],
});

type StoredRow = Stored & { id: number; deadlineDate: string | null; deadlineTime: string | null };

/** One posting as the API answers it: the Seoul day and time of the deadline, never the raw moment. */
function present({ deadlineAt: _deadlineAt, ...row }: StoredRow) {
  return row;
}

function toStored({ deadlineDate, deadlineTime, ...input }: JobPostingInput): Stored {
  const deadlineAt =
    input.deadlineKind === 'date' && deadlineDate !== null
      ? `${deadlineDate}T${deadlineTime ?? '00:00'}:00+09:00`
      : null;
  return { ...input, deadlineAt };
}

const listOrder = 'id DESC';

/** A duplicate posting link is a 409 with a message, not the database's own error. */
async function refuseDuplicateLink<T>(query: Promise<T>) {
  try {
    return await query;
  } catch (error) {
    const { code, constraint } = error as { code?: unknown; constraint?: unknown };
    if (code === '23505' && constraint === 'job_postings_posting_url_key') {
      throw new HttpError(409, 'A job posting with this link already exists');
    }
    throw error;
  }
}

export function registerJobPostingRoutes(app: Express, pool: Pool) {
  app.get('/api/job-postings', async (_req, res) => {
    const rows = (await jobPosting.list(pool, listOrder)) as StoredRow[];
    res.json({ jobPostings: rows.map(present) });
  });
  app.get('/api/job-postings/:id', async (req, res) => {
    const row = (await jobPosting.get(pool, parseId(req.params.id, 'job posting'))) as StoredRow;
    res.json({ jobPosting: present(row) });
  });
  app.post('/api/job-postings', async (req, res) => {
    const input = toStored(jobPostingInput.parse(req.body));
    const row = (await refuseDuplicateLink(jobPosting.insert(pool, input))) as StoredRow;
    res.status(201).json({ jobPosting: present(row) });
  });
  app.put('/api/job-postings/:id', async (req, res) => {
    const id = parseId(req.params.id, 'job posting');
    const input = toStored(jobPostingInput.parse(req.body));
    const row = (await refuseDuplicateLink(jobPosting.update(pool, id, input))) as StoredRow;
    res.json({ jobPosting: present(row) });
  });
  app.delete('/api/job-postings/:id', async (req, res) => {
    await jobPosting.remove(pool, parseId(req.params.id, 'job posting'));
    res.status(204).end();
  });
}
