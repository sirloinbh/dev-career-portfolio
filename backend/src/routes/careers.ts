import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { defineEntity, registerEntityRoutes } from '../entity.js';
import { serviceDate } from '../standard/http.js';
import { experienceOf } from '../usage-period.js';
import { calendarDate, objectBodyError, oneOfError, optionalText, requiredText } from './shared.js';

const employmentTypes = ['full_time', 'contract', 'intern', 'freelance', 'other'] as const;

// An empty end date means the job is still held, so there is no separate status field.
export const careerInput = z
  .object(
    {
      company: requiredText('Company', 100),
      department: optionalText('Department', 100),
      position: optionalText('Job title', 100),
      employmentType: z.enum(employmentTypes, {
        error: oneOfError('Employment type', employmentTypes),
      }),
      startDate: calendarDate('Start date'),
      endDate: calendarDate('End date').nullable().default(null),
      duties: optionalText('Duties', 2000),
      achievements: optionalText('Achievements', 2000),
    },
    objectBodyError,
  )
  .superRefine((input, ctx) => {
    if (input.endDate !== null && input.endDate < input.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date cannot be earlier than start date',
      });
    }
  });

const career = defineEntity<z.output<typeof careerInput>>({
  table: 'careers',
  label: 'Career',
  fields: {
    company: 'company',
    department: 'department',
    position: 'position',
    employmentType: 'employment_type',
    startDate: 'start_date',
    endDate: 'end_date',
    duties: 'duties',
    achievements: 'achievements',
  },
});

const listOrder = 'start_date DESC, careers.id DESC';

/** The careers in the order the list shows them. `limit` bounds the result for callers that need it (the AI tool). */
export function listCareers(db: Pick<Pool, 'query'>, limit?: number) {
  return career.list(db, listOrder, limit);
}

export function registerCareerRoutes(app: Express, pool: Pool) {
  registerEntityRoutes(app, pool, {
    entity: career,
    input: careerInput,
    singular: 'career',
    plural: 'careers',
    order: listOrder,
    // The totals come with the list (#355), so the screen never works them out with the device date.
    list: async (db) => {
      const careers = await listCareers(db);
      const today = serviceDate();
      return { careers, today, experience: experienceOf(careers, today) };
    },
  });
}
