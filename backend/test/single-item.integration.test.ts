import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { lockApplications, lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

// #356 One record by id: GET /api/<entity>/:id answers with the row the list shows, 404 for an id nobody has, and 400
// for an address that is not an id. Each entity is created through the API, so the body is always a valid one.
const entities = [
  {
    path: '/api/careers',
    key: 'career',
    list: 'careers',
    body: { company: 'Single Item Co', employmentType: 'full_time', startDate: '2020-01-06' },
    table: 'careers',
    column: 'company',
    mark: 'Single Item Co',
  },
  {
    path: '/api/educations',
    key: 'education',
    list: 'educations',
    body: {
      school: 'Single Item School',
      degree: 'high_school',
      status: 'graduated',
      startDate: '2019-03-02',
    },
    table: 'educations',
    column: 'school',
    mark: 'Single Item School',
  },
  {
    path: '/api/projects',
    key: 'project',
    list: 'projects',
    body: { name: 'Single Item Project', startDate: '2025-03-03' },
    table: 'projects',
    column: 'name',
    mark: 'Single Item Project',
  },
  {
    path: '/api/skills',
    key: 'skill',
    list: 'skills',
    body: { name: 'Single Item Skill', category: 'tool', proficiency: 3 },
    table: 'skills',
    column: 'name',
    mark: 'Single Item Skill',
  },
  {
    path: '/api/certifications',
    key: 'certification',
    list: 'certifications',
    body: { name: 'Single Item Cert', issuer: 'Test', acquiredDate: '2021-06-09' },
    table: 'certifications',
    column: 'name',
    mark: 'Single Item Cert',
  },
  {
    path: '/api/applications',
    key: 'application',
    list: 'applications',
    body: { companyName: 'Single Item Application', status: 'drafting' },
    table: 'applications',
    column: 'company_name',
    mark: 'Single Item Application',
  },
];

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
for (const entity of entities) {
  test(
    `GET ${entity.path}/:id answers with the list row, 404 for an unknown id and 400 for a bad one`,
    { skip: !url },
    async (t) => {
      await lockPortfolio(t);
      await lockApplications(t);
      const pool = new Pool({ connectionString: url });
      t.after(async () => {
        await pool.query(`DELETE FROM ${entity.table} WHERE ${entity.column} = $1`, [entity.mark]);
        await pool.end();
      });
      await pool.query(`DELETE FROM ${entity.table} WHERE ${entity.column} = $1`, [entity.mark]);

      await withApi(pool, async (call) => {
        const created = await call(entity.path, { method: 'POST', body: entity.body });
        assert.equal(created.status, 201);
        const id = (created.data[entity.key] as { id: number }).id;

        const one = await call(`${entity.path}/${id}`);
        assert.equal(one.status, 200);
        const rows = (await call(entity.path)).data[entity.list] as { id: number }[];
        assert.deepEqual(
          one.data[entity.key],
          rows.find((row) => row.id === id),
        );

        assert.equal((await call(`${entity.path}/2147483000`)).status, 404);
        assert.equal((await call(`${entity.path}/abc`)).status, 400);
      });
    },
  );
}
