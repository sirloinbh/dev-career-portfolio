import { HttpError } from './standard/http.js';

// Ids in an import file (#509). A file may name only its own rows, and the rows of a user who is not the owner get
// new ids, so they never collide with another user's.

type Rows = Record<string, unknown>[];
type Tables = Record<string, Rows>;

// The columns that hold another row's id, as the foreign keys do. The integration test compares this with the database.
export const references: Record<string, Record<string, string>> = {
  projects: { career_id: 'careers' },
  interviews: { application_id: 'applications' },
  cover_letter_questions: { application_id: 'applications' },
  application_status_history: { application_id: 'applications' },
  project_skills: { project_id: 'projects', skill_id: 'skills' },
  application_projects: { application_id: 'applications', project_id: 'projects' },
  attachments: {
    certification_id: 'certifications',
    project_id: 'projects',
    education_id: 'educations',
  },
  application_forms: { application_id: 'applications' },
  resume_drafts: { application_form_id: 'application_forms' },
  search_note_follow_ups: { search_note_id: 'search_notes' },
  company_themes: { application_id: 'applications' },
  application_tailoring: { application_id: 'applications' },
  application_resume_variants: { application_id: 'applications' },
};

const isSet = (value: unknown) => value !== null && value !== undefined;
const idOf = (value: unknown) => String(value);

/**
 * Refuses a row that points at a row the file does not have. A foreign key alone would accept another user's row,
 * because its check does not apply row-level security.
 */
export function checkReferences(tables: Tables) {
  const ids = new Map<string, Set<string>>(
    Object.entries(tables).map(([name, rows]) => [
      name,
      new Set(rows.map((row) => idOf(row['id']))),
    ]),
  );
  for (const [table, columns] of Object.entries(references)) {
    for (const row of tables[table] ?? []) {
      for (const [column, target] of Object.entries(columns)) {
        if (isSet(row[column]) && !ids.get(target)?.has(idOf(row[column]))) {
          throw new HttpError(400, `Table ${table} has a row the database refuses (${column})`);
        }
      }
    }
  }
}

/** A resume variant's coverage report names projects inside its JSON text; an unknown one becomes none. */
function remapCoverage(coverage: unknown, projects: Map<string, number>) {
  if (typeof coverage !== 'string') return coverage;
  let items: unknown;
  try {
    items = JSON.parse(coverage);
  } catch {
    return coverage; // The column's constraint refuses it.
  }
  if (!Array.isArray(items)) return coverage;
  return JSON.stringify(
    items.map((item: unknown) => {
      if (typeof item !== 'object' || item === null || !('projectId' in item)) return item;
      if (!isSet(item.projectId)) return item;
      return { ...item, projectId: projects.get(idOf(item.projectId)) ?? null };
    }),
  );
}

/**
 * The tables with every id replaced by the new one: `newIds` holds, per table, the new id of each id in the file.
 * The references are checked first (`checkReferences`), so each one has a new id. The input is not changed.
 */
export function remapIds(tables: Tables, newIds: Map<string, Map<string, number>>): Tables {
  return Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [
      name,
      rows.map((row) => {
        const copy = { ...row };
        const own = newIds.get(name);
        if (own) copy['id'] = own.get(idOf(row['id']));
        for (const [column, target] of Object.entries(references[name] ?? {})) {
          if (isSet(row[column])) copy[column] = newIds.get(target)?.get(idOf(row[column]));
        }
        if (name === 'application_resume_variants') {
          copy['coverage'] = remapCoverage(row['coverage'], newIds.get('projects') ?? new Map());
        }
        return copy;
      }),
    ]),
  );
}
