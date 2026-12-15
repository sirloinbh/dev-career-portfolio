import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

// #311: the top bar search over this app's records (project-standards docs/directory-rules.md, "Content search").
// `GET /api/search?q=` answers { results } with at most 20 records, newest first: education, careers, projects,
// skills, certifications and job applications (a posting being considered opens on the Postings screen, #444). A record matches when every word of the query appears, ignoring
// case, in its text.

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 100;
const MAX_TITLE_LENGTH = 80;

const queryMessage = 'Search term must be 1 to 100 characters';
export const searchQuery = z.strictObject(
  {
    q: z
      .string({ error: queryMessage })
      .trim()
      .refine((value) => value.length >= 1 && value.length <= MAX_QUERY_LENGTH, queryMessage)
      .refine(
        (value) => !value.includes('\0'),
        'Search term contains a character that is not allowed',
      ),
  },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? 'The search request contains an unknown filter'
        : queryMessage,
  },
);

/** One ILIKE pattern per word; a backslash, % and _ in a word match literally. */
export const wordPatterns = (query: string) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);

// Each branch: a sort time, a title, the screen path, a snippet and the text the words are looked up in.
const BRANCHES = `
  SELECT updated_at AS recorded, 'e' || id AS key, school AS title,
         '/educations/' || id || '/edit' AS path,
         concat_ws(' · ', 'Education', nullif(major, ''), degree) AS snippet,
         concat_ws(' ', school, major, degree, memo) AS haystack
    FROM educations
  UNION ALL
  SELECT updated_at, 'c' || id, company, '/careers/' || id || '/edit',
         concat_ws(' · ', 'Career', nullif(position, ''), nullif(department, '')),
         concat_ws(' ', company, department, position, duties, achievements)
    FROM careers
  UNION ALL
  SELECT updated_at, 'p' || id, name, '/projects/' || id || '/edit',
         concat_ws(' · ', 'Project', nullif(organization, ''), nullif(role, '')),
         concat_ws(' ', name, organization, role, summary, contributions)
    FROM projects
  UNION ALL
  SELECT updated_at, 's' || id, name, '/skills/' || id || '/edit', 'Skill · ' || category,
         concat_ws(' ', name, category, memo)
    FROM skills
  UNION ALL
  SELECT updated_at, 'f' || id, name, '/certifications/' || id || '/edit',
         concat_ws(' · ', 'Certification', nullif(issuer, '')),
         concat_ws(' ', name, issuer, memo)
    FROM certifications
  UNION ALL
  SELECT updated_at, 'a' || id, company_name,
         CASE WHEN status = 'considering' THEN '/postings/' || id || '/edit' ELSE '/applications/' || id END,
         concat_ws(' · ', CASE WHEN status = 'considering' THEN 'Posting' ELSE 'Application' END,
                   nullif(position, ''), status),
         concat_ws(' ', company_name, company_group, position, duties, location, memo,
                   array_to_string(technologies, ' '))
    FROM applications`;

type Row = { title: string; path: string; snippet: string | null };

export function registerSearchRoutes(app: Express, pool: Pool) {
  app.get('/api/search', async (req, res) => {
    const { q } = searchQuery.parse(req.query);
    const { rows } = await pool.query<Row>(
      `SELECT title, path, snippet FROM (${BRANCHES}) AS records
        WHERE haystack ILIKE ALL ($1::text[])
        ORDER BY recorded DESC, key DESC LIMIT ${MAX_RESULTS}`,
      [wordPatterns(q)],
    );
    res.json({
      results: rows.map((row) => ({
        title:
          row.title.length > MAX_TITLE_LENGTH
            ? `${row.title.slice(0, MAX_TITLE_LENGTH - 1)}…`
            : row.title,
        href: row.path,
        kind: 'content',
        ...(row.snippet ? { snippet: row.snippet } : {}),
      })),
    });
  });
}
