import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { lockApplications, testDatabaseUrl, withApi } from './helpers.js';
import { must } from './must.js';

const url = testDatabaseUrl();

type Question = { id: number; question: string; answer: string | null; charLimit: number | null };

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'questions are saved per application as one list, in one transaction',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM applications');

    await withApi(pool, async (call) => {
      const addApplication = async (companyName: string) => {
        const response = await call('/api/applications', {
          method: 'POST',
          body: { companyName, status: 'drafting' },
        });
        assert.equal(response.status, 201);
        return (response.data['application'] as { id: number }).id;
      };
      const first = await addApplication('한국소프트');
      const second = await addApplication('카카오');
      const path = (id: number) => `/api/applications/${String(id)}/questions`;
      const list = async (id: number) => {
        const response = await call(path(id));
        assert.equal(response.status, 200);
        return response.data['questions'] as Question[];
      };
      const save = (id: number, questions: unknown[]) =>
        call(path(id), { method: 'PUT', body: { questions } });

      assert.deepEqual(await list(first), []);

      // A blank answer and a missing limit are NULL. An answer over its limit is still stored.
      const created = await save(first, [
        { question: '  지원 동기  ', answer: ' ', charLimit: 500 },
        { question: '입사 후 포부', answer: '열 글자를 훌쩍 넘는 답변입니다', charLimit: 5 },
        { question: '성장 과정' },
      ]);
      assert.equal(created.status, 200);
      const createdQuestions = created.data['questions'] as Question[];
      const motive = must(createdQuestions[0]);
      const plan = must(createdQuestions[1]);
      const growth = must(createdQuestions[2]);
      assert.deepEqual(created.data['questions'], [
        { id: motive.id, question: '지원 동기', answer: null, charLimit: 500 },
        {
          id: plan.id,
          question: '입사 후 포부',
          answer: '열 글자를 훌쩍 넘는 답변입니다',
          charLimit: 5,
        },
        { id: growth.id, question: '성장 과정', answer: null, charLimit: null },
      ]);

      // Another application's questions never show up in this one's list.
      const other = await save(second, [{ question: '협업 경험', answer: '스터디 운영' }]);
      assert.equal(other.status, 200);
      const teamwork = must((other.data['questions'] as Question[])[0]);
      assert.deepEqual(
        (await list(first)).map((row) => row.id),
        [motive.id, plan.id, growth.id],
      );
      assert.deepEqual(await list(second), [teamwork]);

      // One save moves the last question to the top (two questions swap places, which the
      // order constraint allows at commit), edits it, drops one and adds one.
      const reordered = await save(first, [
        { ...growth, answer: '시골에서 자랐습니다' },
        { ...motive },
        { question: '마지막 한마디', charLimit: 300 },
      ]);
      assert.equal(reordered.status, 200);
      const current = reordered.data['questions'] as Question[];
      assert.deepEqual(current.slice(0, 2), [{ ...growth, answer: '시골에서 자랐습니다' }, motive]);
      assert.equal(current.length, 3);
      assert.ok(![motive.id, plan.id, growth.id].includes(must(current[2]).id));
      assert.deepEqual(await list(first), current);

      // Saving the same list again touches no row, NULL answers included.
      const stamps = async () =>
        (
          await pool.query<{ updated: string }>(
            `SELECT updated_at::text AS updated FROM cover_letter_questions
             WHERE application_id = $1 ORDER BY id`,
            [first],
          )
        ).rows.map((row) => row.updated);
      const before = await stamps();
      assert.equal((await save(first, current)).status, 200);
      assert.deepEqual(await stamps(), before);

      // A question the database refuses (NUL is valid JSON but not PostgreSQL text) rolls back
      // the whole save, including the edits and deletions before it.
      const nul = await save(first, [
        { ...current[0], answer: '바뀌면 안 됨' },
        { question: '새 문항', answer: '바뀌면\u0000안 됨' },
      ]);
      assert.equal(nul.status, 400);
      assert.equal(nul.data['error'], 'Input contains a character that is not allowed (NUL)');
      assert.deepEqual(await list(first), current);

      // Another application's question cannot be pulled into this list.
      const foreign = await save(first, [...current, teamwork]);
      assert.equal(foreign.status, 409);
      assert.equal(
        foreign.data['error'],
        'Some questions do not belong to this application. Please reload the list',
      );
      assert.deepEqual(await list(first), current);
      assert.deepEqual(await list(second), [teamwork]);

      // One question can be deleted on its own, but only through its own application.
      const wrongOwner = await call(`${path(first)}/${String(teamwork.id)}`, { method: 'DELETE' });
      assert.equal(wrongOwner.status, 404);
      assert.equal(wrongOwner.data['error'], 'Cover letter question not found');
      const removed = await call(`${path(first)}/${String(motive.id)}`, { method: 'DELETE' });
      assert.equal(removed.status, 204);
      assert.deepEqual(await list(first), [current[0], current[2]]);
      const again = await call(`${path(first)}/${String(motive.id)}`, { method: 'DELETE' });
      assert.equal(again.status, 404);

      // Deleting the application deletes its questions with it.
      assert.equal(
        (await call(`/api/applications/${String(first)}`, { method: 'DELETE' })).status,
        204,
      );
      const left = await pool.query(
        'SELECT 1 FROM cover_letter_questions WHERE application_id = $1',
        [first],
      );
      assert.equal(left.rowCount, 0);
      assert.deepEqual(await list(second), [teamwork]);

      // A single delete checks the application first, so it names the application, not the question.
      for (const response of [
        await call(path(first)),
        await save(first, []),
        await call(`${path(first)}/${String(must(current[0]).id)}`, { method: 'DELETE' }),
      ]) {
        assert.equal(response.status, 404);
        assert.equal(response.data['error'], 'Application not found');
      }
    });
  },
);

// A list save holds the application row lock until it commits. A single delete must wait for it;
// otherwise it can remove a question between the save's check and its UPDATE, and the save returns
// 200 with that question's edits silently lost (1st review of PR #76).
test(
  'a single delete waits while a list save of the same application holds it',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM applications');

    await withApi(pool, async (call) => {
      const created = await call('/api/applications', {
        method: 'POST',
        body: { companyName: '한국소프트', status: 'drafting' },
      });
      const path = `/api/applications/${String((created.data['application'] as { id: number }).id)}`;
      const saved = await call(`${path}/questions`, {
        method: 'PUT',
        body: { questions: [{ question: '지원 동기' }, { question: '입사 후 포부' }] },
      });
      const plan = must((saved.data['questions'] as Question[])[1]);

      // Stands in for a list save that is still running: the same lock, not yet committed.
      const holder = await pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM applications WHERE id = $1 FOR UPDATE', [
          (created.data['application'] as { id: number }).id,
        ]);
        let settled = false;
        const deleting = call(`${path}/questions/${String(plan.id)}`, { method: 'DELETE' }).then(
          (response) => {
            settled = true;
            return response;
          },
        );
        await new Promise((resolve) => setTimeout(resolve, 300));
        assert.equal(settled, false, 'the delete must wait for the save to finish');
        await holder.query('COMMIT');
        assert.equal((await deleting).status, 204);
      } finally {
        // After a failed assertion the lock is still held; this ends it (after COMMIT it is a no-op).
        await holder.query('ROLLBACK');
        holder.release();
      }
    });
  },
);

test('the database itself refuses rows the API would refuse', { skip: !url }, async (t) => {
  await lockApplications(t);
  const pool = new Pool({ connectionString: url });
  t.after(() => pool.end());
  await pool.query('DELETE FROM applications');
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO applications (company_name, status) VALUES ('한국소프트', 'drafting')
     RETURNING id::text AS id`,
  );
  const applicationId = must(rows[0]).id;
  const insert = (question: string, charLimit: number | null, order: number) =>
    pool.query(
      `INSERT INTO cover_letter_questions (application_id, question, char_limit, display_order)
       VALUES ($1, $2, $3, $4)`,
      [applicationId, question, charLimit, order],
    );
  await assert.rejects(insert('', null, 0), /cover_letter_questions_question_check/);
  await assert.rejects(insert('지원 동기', 0, 0), /cover_letter_questions_char_limit_check/);
  await assert.rejects(insert('지원 동기', 5001, 0), /cover_letter_questions_char_limit_check/);
  await assert.rejects(insert('지원 동기', null, -1), /cover_letter_questions_display_order_check/);
  await insert('지원 동기', 5000, 0);
  await assert.rejects(insert('입사 후 포부', null, 0), /cover_letter_questions_order/);
});

test(
  'earlier answers are searched by text, leaving out the current application',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM applications');

    await withApi(pool, async (call) => {
      const add = async (companyName: string, position: string, questions: unknown[]) => {
        const created = await call('/api/applications', {
          method: 'POST',
          body: { companyName, position, status: 'submitted' },
        });
        const id = (created.data['application'] as { id: number }).id;
        const saved = await call(`/api/applications/${String(id)}/questions`, {
          method: 'PUT',
          body: { questions },
        });
        assert.equal(saved.status, 200);
        return id;
      };
      const older = await add('한국소프트', '백엔드', [
        { question: '지원 동기', answer: '데이터 플랫폼을 만들고 싶습니다.', charLimit: 500 },
        { question: '협업 경험', answer: '100% 몰입했고 a_b 도구를 썼습니다.' },
        { question: '입사 후 포부' },
      ]);
      const current = await add('카카오', '서버', [
        { question: '지원 동기', answer: '플랫폼 팀에서 일하고 싶습니다.' },
      ]);

      type Match = { question: string; answer: string; applicationId: number; companyName: string };
      const search = async (query: string) => {
        const response = await call(`/api/cover-letter-answers?${query}`);
        assert.equal(response.status, 200);
        return response.data['matches'] as (Match & Record<string, unknown>)[];
      };

      // Korean text matches the question or the answer; the newest application comes first.
      assert.deepEqual(
        (await search(`q=${encodeURIComponent('플랫폼')}`)).map((m) => m.companyName),
        ['카카오', '한국소프트'],
      );
      const only = must(
        (await search(`q=${encodeURIComponent('플랫폼')}&exclude=${String(current)}`))[0],
      );
      assert.equal(only.companyName, '한국소프트');
      assert.equal(only.applicationId, older);
      assert.equal(only.question, '지원 동기');
      assert.equal(only.answer, '데이터 플랫폼을 만들고 싶습니다.');
      assert.equal(only['position'], '백엔드');
      assert.match(String(only['date']), /^\d{4}-\d{2}-\d{2}$/);

      // No match, and a question without an answer is never offered.
      assert.deepEqual(await search(`q=${encodeURIComponent('존재하지 않는 문장')}`), []);
      assert.deepEqual(await search(`q=${encodeURIComponent('포부')}`), []);
      // The question text is searched too.
      assert.equal((await search(`q=${encodeURIComponent('협업')}`)).length, 1);
      // % and _ are plain characters, not wildcards.
      assert.equal((await search(`q=${encodeURIComponent('%')}`)).length, 1);
      assert.equal((await search(`q=${encodeURIComponent('a_b')}`)).length, 1);
      assert.deepEqual(await search(`q=${encodeURIComponent('a_c')}`), []);
    });
  },
);
