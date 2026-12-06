import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { upload } from './attachment-upload.js';
import {
  listenForFetch,
  lockApplications,
  lockPortfolio,
  testDatabaseUrl,
  withApi,
} from './helpers.js';
import { makePdf } from './make-pdf.js';

const url = testDatabaseUrl();

type Form = { id: number; applicationId: number | null; extractedText: string; filename: string };

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'application forms are uploaded, read, corrected, downloaded and deleted (#301)',
  { skip: !url },
  async (t) => {
    // application-projects.integration.test.ts clears applications under the portfolio lock only, so both are held.
    await lockPortfolio(t);
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM application_forms');
    await pool.query('DELETE FROM applications');
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO applications (company_name, position, deadline, status)
       VALUES ('구름데이터', '백엔드', '2026-12-05', 'drafting') RETURNING id`,
    );
    const applicationId = rows[0]?.id ?? 0;
    const bytes = makePdf(['지원 동기를 쓰시오', 'Describe a project']);

    const sent = await upload(pool, '/api/application-forms', { name: '지원서.pdf', bytes });
    assert.equal(sent.status, 201);
    const form = sent.data['applicationForm'] as Form;
    assert.equal(form.filename, '지원서.pdf');
    // Helvetica (WinAnsi) has no Korean glyphs, so only the Latin line is read back.
    assert.match(form.extractedText, /Describe a project/);

    await withApi(pool, async (call) => {
      const list = await call('/api/application-forms');
      assert.equal(list.status, 200);
      assert.deepEqual(
        (list.data['applicationForms'] as Form[]).map((f) => f.id),
        [form.id],
      );
      assert.equal((await call(`/api/application-forms/${String(form.id)}`)).status, 200);
      assert.equal((await call('/api/application-forms/999999')).status, 404);

      const fixed = await call(`/api/application-forms/${String(form.id)}`, {
        method: 'PUT',
        body: { extractedText: '1. 지원 동기를 쓰시오 (500자)', applicationId },
      });
      assert.equal(fixed.status, 200, JSON.stringify(fixed.data));
      const saved = fixed.data['applicationForm'] as Form;
      assert.equal(saved.extractedText, '1. 지원 동기를 쓰시오 (500자)');
      assert.equal(saved.applicationId, applicationId);
      // Leaving the link out keeps it; null clears it.
      const kept = await call(`/api/application-forms/${String(form.id)}`, {
        method: 'PUT',
        body: { extractedText: 'again' },
      });
      assert.equal((kept.data['applicationForm'] as Form).applicationId, applicationId);
      assert.equal(
        (
          await call(`/api/application-forms/${String(form.id)}`, {
            method: 'PUT',
            body: { extractedText: 'again', applicationId: 999999 },
          })
        ).status,
        400,
      );
      const cleared = await call(`/api/application-forms/${String(form.id)}`, {
        method: 'PUT',
        body: { extractedText: 'again', applicationId: null },
      });
      assert.equal((cleared.data['applicationForm'] as Form).applicationId, null);
      assert.equal(
        (
          await call('/api/application-forms/999999', {
            method: 'PUT',
            body: { extractedText: 'x' },
          })
        ).status,
        404,
      );
    });

    const { server, port } = await listenForFetch(() => createApp(pool).listen(0, '127.0.0.1'));
    try {
      const response = await fetch(
        `http://127.0.0.1:${String(port)}/api/application-forms/${String(form.id)}/file`,
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/pdf');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    } finally {
      server.close();
    }

    await withApi(pool, async (call) => {
      assert.equal(
        (await call(`/api/application-forms/${String(form.id)}`, { method: 'DELETE' })).status,
        204,
      );
      assert.equal(
        (await call(`/api/application-forms/${String(form.id)}`, { method: 'DELETE' })).status,
        404,
      );
    });
    const { rows: left } = await pool.query('SELECT 1 FROM application_forms');
    assert.equal(left.length, 0);
    await pool.query('DELETE FROM applications');
  },
);

test(
  'deleting an application keeps its form and clears the link (#301)',
  { skip: !url },
  async (t) => {
    // application-projects.integration.test.ts clears applications under the portfolio lock only, so both are held.
    await lockPortfolio(t);
    await lockApplications(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM application_forms');
    await pool.query('DELETE FROM applications');
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO applications (company_name, position, deadline, status)
       VALUES ('구름데이터', '백엔드', '2026-12-05', 'drafting') RETURNING id`,
    );
    await pool.query(
      `INSERT INTO application_forms (application_id, filename, content_type, size_bytes, data)
       VALUES ($1, 'a.pdf', 'application/pdf', 3, '\\x255044')`,
      [rows[0]?.id],
    );
    await pool.query('DELETE FROM applications');
    const { rows: forms } = await pool.query<{ application_id: number | null }>(
      'SELECT application_id FROM application_forms',
    );
    assert.deepEqual(forms, [{ application_id: null }]);
    await pool.query('DELETE FROM application_forms');
  },
);
