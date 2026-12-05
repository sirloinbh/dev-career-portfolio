import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { defineEntity, registerEntityRoutes } from '../entity.js';
import { calendarDate, objectBodyError, oneOfError, optionalText, requiredText } from './shared.js';

const degrees = ['high_school', 'associate', 'bachelor', 'master', 'doctorate', 'other'] as const;
const statuses = ['graduated', 'enrolled', 'on_leave', 'dropped_out'] as const;

const hasTwoDecimalsAtMost = (value: number) => Math.round(value * 100) / 100 === value;

const gpaValue = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .min(0, `${label} must be at least 0`)
    .max(100, `${label} must be at most 100`)
    .refine(hasTwoDecimalsAtMost, `${label} must have at most two decimal places`)
    .nullable()
    .default(null);

export const educationInput = z
  .object(
    {
      school: requiredText('School', 100),
      major: optionalText('Major', 100),
      degree: z.enum(degrees, {
        error: oneOfError('Degree', degrees),
      }),
      status: z.enum(statuses, {
        error: oneOfError('Status', statuses),
      }),
      startDate: calendarDate('Enrollment date'),
      endDate: calendarDate('Graduation date').nullable().default(null),
      gpa: gpaValue('GPA'),
      gpaScale: gpaValue('Maximum GPA'),
      memo: optionalText('Notes', 2000),
    },
    objectBodyError,
  )
  .superRefine((input, ctx) => {
    if (input.endDate !== null && input.endDate < input.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'Graduation date cannot be earlier than the enrollment date',
      });
    }
    if (input.status === 'enrolled' && input.endDate !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'Graduation date must be empty while enrolled',
      });
    }
    // Report on the field that is empty, so the form shows the message under the right input.
    if (input.gpa !== null && input.gpaScale === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['gpaScale'],
        message: 'Maximum GPA is required when GPA is entered',
      });
    }
    if (input.gpa === null && input.gpaScale !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['gpa'],
        message: 'GPA is required when maximum GPA is entered',
      });
    }
    if (input.gpa !== null && input.gpaScale !== null) {
      if (input.gpaScale === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['gpaScale'],
          message: 'Maximum GPA must be greater than 0',
        });
      } else if (input.gpa > input.gpaScale) {
        ctx.addIssue({
          code: 'custom',
          path: ['gpa'],
          message: 'GPA cannot be greater than the maximum GPA',
        });
      }
    }
  });

const education = defineEntity<z.output<typeof educationInput>>({
  table: 'educations',
  label: 'Education',
  fields: {
    school: 'school',
    major: 'major',
    degree: 'degree',
    status: 'status',
    startDate: 'start_date',
    endDate: 'end_date',
    gpa: { column: 'gpa', number: true },
    gpaScale: { column: 'gpa_scale', number: true },
    memo: 'memo',
  },
});

const listOrder = 'start_date DESC, educations.id DESC';

/** The educations in the order the list shows them. `limit` bounds the result for callers that need it (the AI tool). */
export function listEducations(db: Pick<Pool, 'query'>, limit?: number) {
  return education.list(db, listOrder, limit);
}

export function registerEducationRoutes(app: Express, pool: Pool) {
  registerEntityRoutes(app, pool, {
    entity: education,
    input: educationInput,
    singular: 'education',
    plural: 'educations',
    order: listOrder,
  });
}
