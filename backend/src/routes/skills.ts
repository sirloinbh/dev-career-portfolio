import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { defineEntity, registerEntityRoutes, type Row } from '../entity.js';
import { HttpError, serviceDate } from '../standard/http.js';
import { usedMonths } from '../usage-period.js';
import { objectBodyError, oneOfError, optionalText, requiredText } from './shared.js';

// The list shows the categories in this order (issue #34).
const categories = [
  'language',
  'framework',
  'database',
  'infrastructure',
  'tool',
  'other',
] as const;

const proficiencyError = 'Proficiency must be a whole number from 1 to 5';

export const skillInput = z.object(
  {
    name: requiredText('Skill name', 50),
    category: z.enum(categories, {
      error: oneOfError('Category', categories),
    }),
    // A JSON number only: "3" is refused rather than converted, like every other field. One check,
    // not .int().min().max(): past the safe integer range those each fail and repeat the message.
    proficiency: z
      .number({ error: proficiencyError })
      .refine((value) => Number.isInteger(value) && value >= 1 && value <= 5, proficiencyError),
    memo: optionalText('Notes', 2000),
  },
  objectBodyError,
);

const skill = defineEntity<z.output<typeof skillInput>>({
  table: 'skills',
  label: 'Skill',
  fields: { name: 'name', category: 'category', proficiency: 'proficiency', memo: 'memo' },
});

/** The unique index on lower(name) refused the row: the name is taken, whatever its case. */
async function refuseDuplicateName<T>(query: Promise<T>) {
  try {
    return await query;
  } catch (error) {
    const { code, constraint } = error as { code?: unknown; constraint?: unknown };
    if (code === '23505' && constraint === 'skills_name_unique') {
      throw new HttpError(409, 'This skill is already registered');
    }
    throw error;
  }
}

export type Db = Pick<Pool, 'query'>;

/** The skills in the order the list shows them. `limit` bounds the result for callers that need it (the AI tool). */
export async function listSkills(db: Db, limit?: number) {
  // Category in the fixed order above, then the strongest first, then the name. COLLATE "C" keeps
  // the name order the same on every database locale: Latin letters first, then Korean alphabetical order.
  const params: unknown[] = [categories];
  if (limit !== undefined) params.push(limit);
  const { rows } = await db.query<Row<z.output<typeof skillInput>>>(
    `SELECT ${skill.columns} FROM skills
     ORDER BY array_position($1::text[], category), proficiency DESC, lower(name) COLLATE "C"${limit === undefined ? '' : ' LIMIT $2'}`,
    params,
  );
  return rows;
}

type UsedIn = { id: number; name: string; startDate: string; endDate: string | null };

/**
 * The skills as the list shows them, each with the projects that used it (newest start first) and how many whole
 * months those projects cover, overlaps counted once and an open-ended project counted up to `today` (#225).
 */
async function listSkillsWithUsage(db: Db, today: string) {
  const skills = await listSkills(db);
  const { rows } = await db.query<UsedIn & { skillId: number }>(
    `SELECT ps.skill_id AS "skillId", p.id, p.name, p.start_date AS "startDate", p.end_date AS "endDate"
     FROM project_skills ps JOIN projects p ON p.id = ps.project_id
     ORDER BY p.start_date DESC, p.id DESC`,
  );
  return skills.map((skill) => {
    const projects = rows
      .filter((row) => row.skillId === skill.id)
      .map(({ skillId: _skillId, ...project }) => project);
    return { ...skill, projects, usedMonths: usedMonths(projects, today) };
  });
}

export function registerSkillRoutes(app: Express, pool: Pool) {
  registerEntityRoutes(app, pool, {
    entity: skill,
    input: skillInput,
    singular: 'skill',
    plural: 'skills',
    order: 'id',
    list: async (db) => ({ skills: await listSkillsWithUsage(db, serviceDate()) }),
    // One skill in the shape of a list row: the projects that used it and how many whole months they cover.
    one: async (row, db) => {
      const used = await db.query<UsedIn>(
        `SELECT p.id, p.name, p.start_date AS "startDate", p.end_date AS "endDate"
         FROM project_skills ps JOIN projects p ON p.id = ps.project_id
         WHERE ps.skill_id = $1 ORDER BY p.start_date DESC, p.id DESC`,
        [row.id],
      );
      return { ...row, projects: used.rows, usedMonths: usedMonths(used.rows, serviceDate()) };
    },
    guardWrite: refuseDuplicateName,
  });
}
