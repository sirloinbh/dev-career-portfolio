import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { upload } from './attachment-upload.js';
import { lockApplications, lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';
import { makePdf } from './make-pdf.js';

const url = testDatabaseUrl();

type Block = { question: string; answer: string; aiWritten: boolean };

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'a form draft is saved, read back in order, replaced, deleted and goes with its form (#304)',
  { skip: !url },
  async (t) => {
    // Forms may link to applications, which other tests clear, so both locks are held like in the form test.
    await lockPortfolio(t);
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM application_forms');
    const sent = await upload(pool, '/api/application-forms', {
      name: 'form.pdf',
      bytes: makePdf(['Why us?']),
    });
    assert.equal(sent.status, 201);
    const formId = (sent.data['applicationForm'] as { id: number }).id;
    const path = `/api/application-forms/${String(formId)}/draft`;

    await withApi(pool, async (call) => {
      const empty = await call(path);
      assert.equal(empty.status, 200);
      assert.deepEqual(empty.data['blocks'], []);
      assert.equal((await call('/api/application-forms/999999/draft')).status, 404);

      const saved = await call(path, {
        method: 'PUT',
        body: {
          blocks: [
            { question: '지원 동기는?', answer: '성장하고 싶습니다', aiWritten: true },
            { question: 'Strengths', answer: '', aiWritten: false },
          ],
        },
      });
      assert.equal(saved.status, 200, JSON.stringify(saved.data));
      const blocks = saved.data['blocks'] as (Block & { updatedAt: string })[];
      assert.deepEqual(
        blocks.map(({ question, answer, aiWritten }) => ({ question, answer, aiWritten })),
        [
          { question: '지원 동기는?', answer: '성장하고 싶습니다', aiWritten: true },
          { question: 'Strengths', answer: '', aiWritten: false },
        ],
      );
      assert.ok(blocks[0]?.updatedAt);
      assert.deepEqual(
        blocks.map((b) => (b as { feedback?: string | null }).feedback),
        [null, null],
        'no feedback is stored as null',
      );

      // Feedback is kept with the draft and comes back on a read (#368).
      const rated = await call(path, {
        method: 'PUT',
        body: {
          blocks: [
            { question: 'Q1', answer: 'A', aiWritten: true, feedback: 'useful' },
            { question: 'Q2', answer: 'B', aiWritten: true, feedback: 'not_useful' },
            { question: 'Q3', answer: 'C', aiWritten: false, feedback: null },
          ],
        },
      });
      assert.equal(rated.status, 200, JSON.stringify(rated.data));
      const reread = await call(path);
      assert.deepEqual(
        (reread.data['blocks'] as { feedback: string | null }[]).map((b) => b.feedback),
        ['useful', 'not_useful', null],
      );

      // Saving again replaces the list.
      const replaced = await call(path, {
        method: 'PUT',
        body: { blocks: [{ question: 'Only one', answer: 'Edited', aiWritten: false }] },
      });
      assert.equal((replaced.data['blocks'] as Block[]).length, 1);
      assert.equal(((await call(path)).data['blocks'] as Block[])[0]?.answer, 'Edited');
      assert.equal(
        (
          await call('/api/application-forms/999999/draft', {
            method: 'PUT',
            body: { blocks: [{ question: 'Q', answer: 'A', aiWritten: true }] },
          })
        ).status,
        404,
      );

      assert.equal((await call(path, { method: 'DELETE' })).status, 204);
      assert.deepEqual((await call(path)).data['blocks'], []);

      // Deleting the form deletes its draft.
      await call(path, {
        method: 'PUT',
        body: { blocks: [{ question: 'Q', answer: 'A', aiWritten: true }] },
      });
      assert.equal(
        (await call(`/api/application-forms/${String(formId)}`, { method: 'DELETE' })).status,
        204,
      );
    });
    const { rows } = await pool.query('SELECT 1 FROM resume_drafts');
    assert.equal(rows.length, 0);
  },
);
