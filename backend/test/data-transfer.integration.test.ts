import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Pool } from 'pg';

import { dataTables, skippedTables } from '../src/routes/data.js';
import { testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();
const schema = 'export_test';
const migrations = fileURLToPath(new URL('../../database/migrations/', import.meta.url));

type Call = Parameters<Parameters<typeof withApi>[1]>[0];
type Tables = Record<string, Record<string, unknown>[]>;

// The other test files empty and refill the shared tables in parallel, so a test that wipes every
// table works in its own schema (a copy of all migrations) and leaves their data alone.
async function createSchema() {
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.query(`CREATE SCHEMA ${schema}`);
  const client = await admin.connect();
  try {
    await client.query(`SET search_path = ${schema}`);
    for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
      await client.query(await readFile(`${migrations}${file}`, 'utf8'));
    }
  } finally {
    client.release();
    await admin.end();
  }
  return new Pool({ connectionString: url, options: `-c search_path=${schema}` });
}

async function seed(pool: Pool) {
  await pool.query(`INSERT INTO app_settings (key, value) VALUES ('theme', '어두운 화면')`);
  await pool.query(
    `INSERT INTO educations (school, major, degree, status, start_date, end_date, gpa, gpa_scale, memo)
     VALUES ('한국대학교', '컴퓨터공학', 'bachelor', 'graduated', '2014-03-02', '2020-02-20', 3.85, 4.5, '졸업')`,
  );
  await pool.query(
    `INSERT INTO careers (company, department, position, employment_type, start_date, end_date, duties)
     VALUES ('한빛소프트', '개발팀', '백엔드 개발자', 'full_time', '2020-03-02', NULL, '결제 API 개발')`,
  );
  await pool.query(
    `INSERT INTO projects (name, organization, start_date, summary, career_id)
     VALUES ('주문 관리 서비스', '한빛소프트', '2021-01-04', '주문 처리', (SELECT id FROM careers LIMIT 1))`,
  );
  await pool.query(
    `INSERT INTO skills (name, category, proficiency, memo) VALUES ('TypeScript', 'language', 4, '주력')`,
  );
  await pool.query(
    `INSERT INTO certifications (name, issuer, acquired_date, expiry_date, score)
     VALUES ('정보처리기사', '한국산업인력공단', '2019-06-09', '2029-06-08', '합격')`,
  );
  await pool.query(
    `INSERT INTO applications (company_name, position, deadline, status, memo)
     VALUES ('구름데이터', '백엔드 개발', '2026-12-05', 'drafting', '링크 첨부')`,
  );
  // A posting being considered, with every posting column set (#440): the array, the time and the pick lists round-trip.
  await pool.query(
    `INSERT INTO applications (company_name, position, posting_url, status, company_group, company_size, company_kind,
       watch, fit, deadline, deadline_time, selection_process, test_status, experience, min_years, max_years, duties,
       technologies, location, salary, salary_min, salary_max, salary_tag, source)
     VALUES ('예시전자', '서버 개발자', 'https://example.com/jobs/1', 'considering', '예시그룹', 'large', '제조',
       'interest', 'high', '2026-12-31', '18:00', '서류, 코딩테스트', 'has_test', '경력 3~10년', 3, 10, '결제 서버',
       ARRAY['Java', 'Spring'], '서울 강남', '4,000~6,000만원', 4000, 6000, '상위 20%', 'wanted')`,
  );
  await pool.query(
    `INSERT INTO cover_letter_questions (application_id, question, answer, char_limit, display_order)
     VALUES ((SELECT id FROM applications LIMIT 1), '지원 동기는?', '성장하고 싶습니다', 500, 0),
            ((SELECT id FROM applications LIMIT 1), '강점은?', NULL, NULL, 1)`,
  );
  await pool.query(
    `INSERT INTO interviews (application_id, round, scheduled_at, format, questions)
     VALUES ((SELECT id FROM applications LIMIT 1), 1, '2026-12-10T05:00:00Z', 'video', '자기소개를 해 주세요')`,
  );
  await pool.query(
    `INSERT INTO application_status_history (application_id, from_status, status)
     VALUES ((SELECT id FROM applications LIMIT 1), NULL, 'drafting')`,
  );
  await pool.query(
    `INSERT INTO project_skills (project_id, skill_id)
     VALUES ((SELECT id FROM projects LIMIT 1), (SELECT id FROM skills LIMIT 1))`,
  );
  await pool.query(
    `INSERT INTO application_projects (application_id, project_id)
     VALUES ((SELECT id FROM applications LIMIT 1), (SELECT id FROM projects LIMIT 1))`,
  );
  // Binary bytes that are not valid UTF-8 must survive the base64 round trip (#227).
  const bytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00, 0xff, 0xfe, 0x80]);
  await pool.query(
    `INSERT INTO attachments (certification_id, filename, content_type, size_bytes, data)
     VALUES ((SELECT id FROM certifications LIMIT 1), '자격증.pdf', 'application/pdf', $1, $2)`,
    [bytes.length, bytes],
  );
  // An education's file keeps its kind through export and import (#294).
  await pool.query(
    `INSERT INTO attachments (education_id, kind, filename, content_type, size_bytes, data)
     VALUES ((SELECT id FROM educations LIMIT 1), 'transcript', '성적증명서.pdf', 'application/pdf', $1, $2)`,
    [bytes.length, bytes],
  );
  // An application form keeps its bytes and its text through the same round trip (#301).
  await pool.query(
    `INSERT INTO application_forms (application_id, filename, content_type, size_bytes, data, extracted_text)
     VALUES ((SELECT id FROM applications LIMIT 1), '지원서.pdf', 'application/pdf', $1, $2, '지원 동기는?')`,
    [bytes.length, bytes],
  );
  await pool.query(
    `INSERT INTO resume_drafts (application_form_id, position, question, answer, ai_written)
     VALUES ((SELECT id FROM application_forms LIMIT 1), 0, '지원 동기는?', '성장하고 싶습니다', true)`,
  );
  await pool.query(
    `INSERT INTO branding_links (platform, label, url, sort_order)
     VALUES ('github', '깃허브', 'https://github.com/example', 0), ('blog', '기술 블로그', 'https://blog.example.com', 1)`,
  );
  await pool.query(
    `INSERT INTO search_notes (note_date, title, body) VALUES ('2026-12-01', '1차 검색', '카카오, 네이버 확인')`,
  );
  await pool.query(
    `INSERT INTO search_note_follow_ups (search_note_id, position, text, done)
     VALUES ((SELECT id FROM search_notes LIMIT 1), 0, 'LG 공고 다시 확인', false)`,
  );
  // A tailored resume variant (#460): the coverage report travels as JSON.
  await pool.query(
    `INSERT INTO application_resume_variants (application_id, body, coverage)
     VALUES ((SELECT id FROM applications LIMIT 1), '# 이력서', '[{"item":"Node.js 3년","list":"requirements","status":"not","evidence":null,"projectId":null}]')`,
  );
  await pool.query(
    `INSERT INTO company_themes (application_id, homepage_url, tokens, source_notes)
     VALUES ((SELECT id FROM applications LIMIT 1), 'https://example.com', '{"version":1,"radius":8}', ARRAY['Brand colour from the theme-color meta tag'])`,
  );
  // The posting requirements of an application (#459): lists travel as JSON.
  await pool.query(
    `INSERT INTO application_tailoring (application_id, source, posting_text, requirements, preferred, duties)
     VALUES ((SELECT id FROM applications LIMIT 1), 'pasted', '지원요건: Node.js 3년', '["Node.js 3년"]'::jsonb, '["AWS 경험"]'::jsonb, '[]'::jsonb)`,
  );
}

const exportAll = async (call: Call) => {
  const { status, data } = await call('/api/data/export');
  assert.equal(status, 200);
  return data as { format: string; version: number; exportedAt: string; tables: Tables };
};

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'export, wipe and import give the same rows back, Korean text included (#222)',
  { skip: !url },
  async (t) => {
    const pool = await createSchema();
    t.after(async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });

    // Every table of the schema is either exported or knowingly left out, so a new table cannot be forgotten.
    const { rows: found } = await pool.query<{ name: string }>(
      `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`,
    );
    const known = new Set<string>([...dataTables.map((table) => table.name), ...skippedTables]);
    assert.deepEqual(
      found.map((table) => table.name).filter((name) => !known.has(name)),
      [],
      'a table is neither exported nor listed in skippedTables (backend/src/routes/data.ts)',
    );

    await seed(pool);
    await withApi(pool, async (call) => {
      const before = await exportAll(call);
      assert.equal(before.format, 'dev-career-portfolio-export');
      assert.equal(before.version, 1);
      assert.equal(before.tables['educations']?.[0]?.['school'], '한국대학교');
      assert.equal(before.tables['cover_letter_questions']?.length, 2);
      assert.equal(before.tables['attachments']?.[0]?.['data'], 'JVBERi0A//6A');
      assert.deepEqual(
        before.tables['attachments']?.map((a) => a['kind']),
        [null, 'transcript'],
      );
      assert.equal(before.tables['application_forms']?.[0]?.['data'], 'JVBERi0A//6A');
      for (const table of dataTables) {
        assert.ok((before.tables[table.name]?.length ?? 0) > 0, `${table.name} has a seeded row`);
      }

      // A share link turned on before the import must not open whatever the file puts at its ids (#518).
      const created = await call('/api/share-links', {
        method: 'POST',
        body: { label: 'before import', educations: [before.tables['educations']?.[0]?.['id']] },
      });
      assert.equal(created.status, 201);
      const sharePath = `/api/share/${created.data['token'] as string}`;
      assert.equal((await call(sharePath)).status, 200);
      await pool.query(
        `INSERT INTO share_links (label, token_hash, items, user_id)
         VALUES ('other user', repeat('0', 64), '{}', 'someone-else')`,
      );

      // Wipe everything, add a stray row the file does not have, then import the file.
      await pool.query(
        `TRUNCATE ${dataTables.map((table) => table.name).join(', ')} RESTART IDENTITY`,
      );
      await pool.query(
        `INSERT INTO skills (name, category, proficiency) VALUES ('Stray', 'tool', 1)`,
      );
      const imported = await call('/api/data/import', { method: 'POST', body: before });
      assert.equal(imported.status, 200);
      assert.deepEqual(
        (imported.data['imported'] as Record<string, number>)['cover_letter_questions'],
        2,
      );
      assert.equal(imported.data['revokedShareLinks'], 1);
      assert.equal((await call(sharePath)).status, 404);
      const { rows: others } = await pool.query(
        `SELECT 1 FROM share_links WHERE user_id = 'someone-else' AND revoked_at IS NULL`,
      );
      assert.equal(others.length, 1, "another user's link stays on");

      const after = await exportAll(call);
      assert.deepEqual(after.tables, before.tables);

      // Replace, not merge: the stray row is gone. New rows continue after the highest imported id.
      const ids = after.tables['skills']?.map((row) => row['name']);
      assert.deepEqual(ids, ['TypeScript']);
      const added = await call('/api/skills', {
        method: 'POST',
        body: { name: 'Go', category: 'language', proficiency: 3 },
      });
      assert.equal(added.status, 201);
      assert.equal((added.data['skill'] as { id: number }).id, 2);
    });
  },
);

test(
  'the column is dropped, and an older export that still has it imports (#332)',
  { skip: !url },
  async (t) => {
    const pool = await createSchema();
    t.after(async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });
    const { rows } = await pool.query(
      `SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'projects' AND column_name = 'technologies'`,
    );
    assert.equal(rows.length, 0, 'projects.technologies is gone');
    await seed(pool);
    await withApi(pool, async (call) => {
      const before = await exportAll(call);
      assert.ok(!('technologies' in (before.tables['projects']?.[0] ?? {})));
      const old = {
        ...before,
        tables: {
          ...before.tables,
          projects: (before.tables['projects'] ?? []).map((row) => ({
            ...row,
            technologies: ['TypeScript', '한글 도구'],
          })),
        },
      };
      const imported = await call('/api/data/import', { method: 'POST', body: old });
      assert.equal(imported.status, 200);
      assert.deepEqual((await exportAll(call)).tables, before.tables);
    });
  },
);

test('a broken or wrong file changes nothing (#222)', { skip: !url }, async (t) => {
  const pool = await createSchema();
  t.after(async () => {
    await pool.query(`DROP SCHEMA ${schema} CASCADE`);
    await pool.end();
  });
  await seed(pool);
  await withApi(pool, async (call) => {
    const before = await exportAll(call);
    const refuse = async (body: unknown, message: RegExp) => {
      const { status, data } = await call('/api/data/import', { method: 'POST', body });
      assert.equal(status, 400);
      assert.match(String(data['error']), message);
      assert.deepEqual((await exportAll(call)).tables, before.tables);
    };

    const good = { ...before, tables: { ...before.tables, skills: [] } };
    await refuse({ ...good, version: 2 }, /Unsupported export version/);
    await refuse({ ...good, format: 'x' }, /not a Dev Career Portfolio export/);
    await refuse(
      { ...good, tables: { ...good.tables, skills: [{ id: 1, nope: 1 }] } },
      /unknown column nope/,
    );
    await refuse(
      { ...good, tables: { ...good.tables, skills: [{ id: 1, name: 'x' }] } },
      /missing column/,
    );

    // A row the database refuses, after valid rows were already inserted: the whole import rolls back.
    const stamp = '2026-01-01T00:00:00.000Z';
    const skill = (proficiency: number) => ({
      id: 1,
      name: 'Rust',
      category: 'language',
      proficiency,
      memo: null,
      created_at: stamp,
      updated_at: stamp,
    });
    await refuse(
      { ...good, tables: { ...good.tables, skills: [skill(9)] } },
      /Table skills has a row the database refuses/,
    );
    // A pointer to a row the file does not contain is refused too.
    const orphan = { ...before.tables['cover_letter_questions']?.[0], application_id: 999 };
    await refuse(
      { ...good, tables: { ...good.tables, applications: [], cover_letter_questions: [orphan] } },
      /refuses/,
    );
  });
});

// Made-up numbers only; the real goal values are personal and never go into a test.
async function setUpLevel(call: Call) {
  const setup = {
    lv0Start: '2020-01-01',
    lv1Start: '2021-01-01',
    metrics: [
      {
        key: 'lift',
        label: 'Lift total',
        kind: 'curve',
        unit: 'kg',
        roundingUnit: 5,
        curve: 'linear',
        baseline: 100,
        final: 210,
      },
    ],
  };
  assert.equal((await call('/api/level/setup', { method: 'PUT', body: setup })).status, 200);
  const view = (await call('/api/level')).data as { metrics: { id: number }[] };
  const metricId = view.metrics[0]?.id ?? 0;
  assert.equal((await call('/api/level/plan', { method: 'POST' })).status, 200);
  const result = { metricId, level: 1, value: 112.5, measuredOn: '2021-02-01' };
  assert.equal((await call('/api/level/results', { method: 'POST', body: result })).status, 201);
}

// Everything but the date of the day, which the view computes on each read.
const levelView = async (call: Call) => {
  const { today: _today, ...view } = (await call('/api/level')).data as Record<string, unknown>;
  return view;
};

const levelTables = [
  'goal_settings',
  'goal_metrics',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
  'goal_links',
];

test(
  'the Level data travels in the optional level section and a file without it leaves it alone (#345)',
  { skip: !url },
  async (t) => {
    const pool = await createSchema();
    t.after(async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });
    await seed(pool);
    await withApi(pool, async (call) => {
      await setUpLevel(call);
      const file = (await call('/api/data/export')).data as Record<string, unknown> & {
        tables: Tables;
        level: { version: number; tables: Tables };
      };
      assert.equal(file['version'], 1, 'the section is optional, so the version stays');
      assert.equal(file.level.version, 1);
      assert.equal(file.level.tables['level_results']?.length, 1);
      assert.ok(!('level_results' in file.tables), 'the Level tables are not in tables');
      const view = await levelView(call);

      // Restore into an empty database: the same view comes back.
      await pool.query(
        `TRUNCATE ${dataTables.map((table) => table.name).join(', ')}, ${levelTables.join(', ')} RESTART IDENTITY`,
      );
      assert.equal((await call('/api/data/import', { method: 'POST', body: file })).status, 200);
      assert.deepEqual(await levelView(call), view);

      // A file without the section keeps the Level tables as they are.
      const { level: _level, ...older } = file;
      assert.equal((await call('/api/data/import', { method: 'POST', body: older })).status, 200);
      assert.deepEqual(await levelView(call), view);

      // The data tables' own TRUNCATE never touches the Level tables.
      assert.ok(dataTables.every((table) => !levelTables.includes(table.name)));

      // A broken section is refused before anything changes.
      const before = await exportAll(call);
      const broken = await call('/api/data/import', {
        method: 'POST',
        body: {
          ...file,
          tables: { ...file.tables, skills: [] },
          level: { version: 9, tables: {} },
        },
      });
      assert.equal(broken.status, 400);
      assert.deepEqual((await exportAll(call)).tables, before.tables);
      assert.deepEqual(await levelView(call), view);
    });
  },
);

test(
  'an export with 100 attachments and 7 files of 5 MB round-trips to identical tables (#359, #541)',
  { skip: !url },
  async (t) => {
    const pool = await createSchema();
    t.after(async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });
    await seed(pool);
    // 100 files of 200 kB each with different bytes, on top of the 2 that seed() added.
    for (let index = 0; index < 100; index += 1) {
      const bytes = Buffer.alloc(200_000, index);
      await pool.query(
        `INSERT INTO attachments (certification_id, filename, content_type, size_bytes, data)
         VALUES ((SELECT id FROM certifications LIMIT 1), $1, 'application/pdf', $2, $3)`,
        [`file-${String(index)}.pdf`, bytes.length, bytes],
      );
    }
    // Files at the size limit, more than one import statement carries.
    for (let index = 0; index < 7; index += 1) {
      const bytes = Buffer.alloc(5 * 1024 * 1024, index + 100);
      await pool.query(
        `INSERT INTO attachments (certification_id, filename, content_type, size_bytes, data)
         VALUES ((SELECT id FROM certifications LIMIT 1), $1, 'application/pdf', $2, $3)`,
        [`large-${String(index)}.pdf`, bytes.length, bytes],
      );
    }
    await withApi(pool, async (call) => {
      const before = await exportAll(call);
      assert.equal(before.tables['attachments']?.length, 109);
      await pool.query(
        `TRUNCATE ${dataTables.map((table) => table.name).join(', ')} RESTART IDENTITY`,
      );
      const restored = await call('/api/data/import', { method: 'POST', body: before });
      assert.equal(restored.status, 200, JSON.stringify(restored.data));
      assert.deepEqual((await exportAll(call)).tables, before.tables);
    });
  },
);

test(
  'a file made before migrations 024 and 028 restores, and a missing NOT NULL column is still refused (#419)',
  { skip: !url },
  async (t) => {
    const pool = await createSchema();
    t.after(async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });
    await seed(pool);
    await withApi(pool, async (call) => {
      const before = await exportAll(call);
      // An old backup: certifications without cert_manager_id (024), resume_drafts without feedback (028).
      const strip = (rows: Record<string, unknown>[] | undefined, column: string) =>
        (rows ?? []).map(({ [column]: _dropped, ...rest }) => rest);
      assert.ok((before.tables['resume_drafts'] ?? []).length > 0);
      const old = {
        ...before,
        tables: {
          ...before.tables,
          certifications: strip(before.tables['certifications'], 'cert_manager_id'),
          resume_drafts: strip(before.tables['resume_drafts'], 'feedback'),
        },
      };
      const imported = await call('/api/data/import', { method: 'POST', body: old });
      assert.equal(imported.status, 200, JSON.stringify(imported.data));
      const after = await exportAll(call);
      assert.deepEqual(after.tables, before.tables, 'the missing columns come back as NULL');

      // A missing NOT NULL column without a default is still refused, and nothing changes.
      const refuse = async (tables: Tables, message: RegExp) => {
        const { status, data } = await call('/api/data/import', {
          method: 'POST',
          body: { ...before, tables },
        });
        assert.equal(status, 400);
        assert.match(String(data['error']), message);
        assert.deepEqual((await exportAll(call)).tables, before.tables);
      };
      await refuse(
        { ...before.tables, skills: strip(before.tables['skills'], 'name') },
        /Table skills, row 1: missing column name/,
      );
      // Rows of one table must leave out the same columns.
      const [first, second] = before.tables['attachments'] ?? [];
      assert.ok(first && second);
      await refuse(
        {
          ...before.tables,
          attachments: [first, ...strip([second], 'created_at')],
        },
        /row 2: has different columns from row 1/,
      );
    });
  },
);

test(
  'a file made before the posting columns and search notes restores with their defaults (#448)',
  { skip: !url },
  async (t) => {
    const pool = await createSchema();
    t.after(async () => {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });
    await seed(pool);
    await withApi(pool, async (call) => {
      const before = await exportAll(call);
      const postingColumns = [
        'company_group',
        'company_size',
        'company_kind',
        'watch',
        'fit',
        'deadline_kind',
        'deadline_time',
        'selection_process',
        'test_status',
        'experience',
        'min_years',
        'max_years',
        'duties',
        'technologies',
        'location',
        'salary',
        'salary_min',
        'salary_max',
        'salary_tag',
        'source',
        'posting_url',
      ];
      // The considering row is a newer stage; an old file never had it, so it is left out as well.
      const oldApplications = (before.tables['applications'] ?? [])
        .filter((row) => row['status'] !== 'considering')
        .map((row) =>
          Object.fromEntries(Object.entries(row).filter(([key]) => !postingColumns.includes(key))),
        );
      const {
        search_notes: _notes,
        search_note_follow_ups: _followUps,
        company_themes: _themes,
        application_tailoring: _tailoring,
        application_resume_variants: _variants,
        ...oldTables
      } = before.tables;
      const old = { ...before, tables: { ...oldTables, applications: oldApplications } };
      const imported = await call('/api/data/import', { method: 'POST', body: old });
      assert.equal(imported.status, 200, JSON.stringify(imported.data));
      const after = await exportAll(call);
      assert.equal(after.tables['applications']?.length, 1);
      const [row] = after.tables['applications'] ?? [];
      assert.equal(row?.['company_size'], 'unknown');
      assert.equal(row?.['deadline_kind'], 'date');
      assert.equal(row?.['source'], 'other');
      assert.deepEqual(row?.['technologies'], []);
      assert.deepEqual(after.tables['search_notes'], []);
      assert.deepEqual(after.tables['search_note_follow_ups'], []);
      assert.deepEqual(after.tables['company_themes'], []);
      assert.deepEqual(after.tables['application_tailoring'], []);
      assert.deepEqual(after.tables['application_resume_variants'], []);
    });
  },
);
