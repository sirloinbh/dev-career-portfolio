// The AI tools of Dev Career Portfolio (project-standards#711, ADR-0017). shared-ai lists and calls them over
// /internal/tools; standard/tools.ts checks the signed call, the scope, and writes the audit row.
import type { PoolClient } from 'pg';
import { z } from 'zod/v4';

import { serviceTime } from './deadline.js';
import {
  applicationFields,
  findApplicationByPosting,
  insertApplication,
} from './routes/applications.js';
import { listCareers } from './routes/careers.js';
import { listCertifications } from './routes/certifications.js';
import { listEducations } from './routes/educations.js';
import { listProjects } from './routes/projects.js';
import { type Db, listSkills } from './routes/skills.js';
import { serviceDate } from './standard/http.js';
import { defineTool } from './standard/tools.js';
import { todaySummary } from './today-summary.js';

// A tool never returns the whole list at once.
const listInput = z.object({ limit: z.int().min(1).max(200).default(50) });

export const tools = [
  // The one write tool: a job-posting reader (news-digest) saves a posting here. A new application always starts as a
  // draft. The same posting link is saved once: a second call answers with the application the first call made.
  defineTool({
    name: 'create_application',
    description:
      'Add a job application as a draft: company name, position, job posting link and deadline (YYYY-MM-DD) and notes. If an application with the same posting link exists, nothing is added and that application is returned with duplicate true.',
    input: applicationFields.pick({
      companyName: true,
      position: true,
      postingUrl: true,
      deadline: true,
      memo: true,
    }),
    access: 'write',
    action: 'create',
    entity: 'application',
    run: async (input, { db }: { db: Pick<PoolClient, 'query'> }) => {
      const same = input.postingUrl ? await findApplicationByPosting(db, input.postingUrl) : null;
      if (same) return { result: { application: same, duplicate: true }, entityId: same.id };
      const application = await insertApplication(db, { ...input, status: 'drafting' });
      return {
        result: { application, duplicate: false },
        entityId: application.id,
        after: { companyName: application['companyName'], postingUrl: application['postingUrl'] },
      };
    },
  }),
  defineTool({
    name: 'today_summary',
    description:
      "Today's figures of this app for the home screen: a headline, up to 4 label/value pairs, whether anything was recorded, and the app path to open. Counts only; no names, titles or notes.",
    input: z.object({ date: z.iso.date().optional() }),
    access: 'read',
    action: 'read',
    entity: 'summary',
    run: async ({ date }, { db }: { db: Db }) => {
      const today = serviceDate();
      const day = date ?? today;
      return { result: await todaySummary(db, day, day === today ? serviceTime() : null) };
    },
  }),
  defineTool({
    name: 'list_skills',
    description:
      'List the registered skills (at most 200, default 50) with category, proficiency 1 to 5 and notes, grouped by category, strongest first.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'skill',
    run: async ({ limit }, { db }: { db: Db }) => ({ result: await listSkills(db, limit) }),
  }),
  defineTool({
    name: 'list_careers',
    description:
      'List the registered careers (at most 200, default 50) with company, department, job title, employment type, dates, duties and achievements, newest start first.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'career',
    run: async ({ limit }, { db }: { db: Db }) => ({ result: await listCareers(db, limit) }),
  }),
  defineTool({
    name: 'list_educations',
    description:
      'List the registered educations (at most 200, default 50) with school, major, degree, status, dates, GPA and notes, newest start first.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'education',
    run: async ({ limit }, { db }: { db: Db }) => ({ result: await listEducations(db, limit) }),
  }),
  defineTool({
    name: 'list_projects',
    description:
      'List the registered projects (at most 200, default 50) with organization, dates, role, summary, contributions, links and skill ids, newest start first.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'project',
    run: async ({ limit }, { db }: { db: Db }) => ({ result: await listProjects(db, limit) }),
  }),
  defineTool({
    name: 'list_certifications',
    description:
      'List the registered certifications (at most 200, default 50) with issuer, date earned, expiry date, score and notes, newest first.',
    input: listInput,
    access: 'read',
    action: 'read',
    entity: 'certification',
    run: async ({ limit }, { db }: { db: Db }) => ({
      result: await listCertifications(db, limit),
    }),
  }),
];
