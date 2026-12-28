import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkReferences, remapIds } from '../src/data-ids.js';

// #509: the ids of an import file, without a database.
const tables = {
  projects: [{ id: 1, career_id: null }],
  skills: [{ id: 2 }],
  project_skills: [{ project_id: 1, skill_id: 2 }],
  application_resume_variants: [
    { id: 3, application_id: 4, coverage: '[{"projectId":1},{"projectId":9},{"projectId":null}]' },
  ],
  applications: [{ id: 4 }],
};

test('every reference is renumbered, those inside a coverage report too', () => {
  const ids = new Map([
    ['projects', new Map([['1', 11]])],
    ['skills', new Map([['2', 12]])],
    ['applications', new Map([['4', 14]])],
    ['application_resume_variants', new Map([['3', 13]])],
  ]);
  const mapped = remapIds(tables, ids);
  assert.deepEqual(mapped['projects'], [{ id: 11, career_id: null }]);
  assert.deepEqual(mapped['project_skills'], [{ project_id: 11, skill_id: 12 }]);
  assert.deepEqual(mapped['application_resume_variants'], [
    {
      id: 13,
      application_id: 14,
      coverage: '[{"projectId":11},{"projectId":null},{"projectId":null}]',
    },
  ]);
  assert.equal(tables.projects[0]?.id, 1, 'the file’s rows are not changed');
});

test('a row pointing outside the file is refused', () => {
  checkReferences(tables);
  assert.throws(
    () => checkReferences({ ...tables, skills: [] }),
    /Table project_skills has a row the database refuses/,
  );
});
