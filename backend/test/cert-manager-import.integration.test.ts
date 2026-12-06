import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import type { CertManagerClient } from '../src/cert-manager-client.js';
import { parseEarnedAnswer } from '../src/cert-manager-client.js';
import { lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

type Cert = {
  id: number;
  name: string;
  score: string | null;
  memo: string | null;
  certManagerId: string | null;
};

const earned = (score: string) => ({
  certifications: [
    { id: 11, name: '정보처리기사', issuer: '한국산업인력공단', passedOn: '2024-05-17', score },
    {
      id: 12,
      name: 'OPIc',
      issuer: 'ACTFL',
      passedOn: '2023-03-01',
      grade: 'IH',
      expiresOn: '2026-03-01',
    },
    { id: 13, name: 'No date', issuer: 'X', passedOn: null },
  ],
});

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'import adds, updates once, never duplicates, keeps notes and leaves manual rows alone (#297)',
  { skip: !url },
  async (t) => {
    await lockPortfolio(t);
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM certifications');
    await pool.query(
      `INSERT INTO certifications (name, issuer, acquired_date, memo)
       VALUES ('정보처리기사', '한국산업인력공단', '2021-06-09', 'typed by hand')`,
    );
    let answer = earned('78');
    const client: CertManagerClient = {
      listEarned: () => Promise.resolve(parseEarnedAnswer(answer)),
    };

    await withApi(
      pool,
      async (call) => {
        const first = await call('/api/certifications/import-cert-manager', { method: 'POST' });
        assert.equal(first.status, 200, JSON.stringify(first.data));
        assert.deepEqual(first.data['import'], {
          created: 2,
          updated: 0,
          unchanged: 0,
          skipped: 1,
        });

        // Same answer again: nothing changes and nothing is added.
        const second = await call('/api/certifications/import-cert-manager', { method: 'POST' });
        assert.deepEqual(second.data['import'], {
          created: 0,
          updated: 0,
          unchanged: 2,
          skipped: 1,
        });
        const list = (await call('/api/certifications')).data['certifications'] as Cert[];
        assert.equal(list.length, 3);
        // The hand-typed row with the same name stays separate and untouched.
        const manual = list.find((c) => c.certManagerId === null);
        assert.equal(manual?.memo, 'typed by hand');
        assert.equal(manual?.score, null);

        // A note on an imported row survives the next import, which updates only the changed score.
        const imported = list.find((c) => c.certManagerId === 'id:11');
        assert.ok(imported);
        const noted = await call(`/api/certifications/${String(imported.id)}`, {
          method: 'PUT',
          body: {
            name: imported.name,
            issuer: '한국산업인력공단',
            acquiredDate: '2024-05-17',
            expiryDate: null,
            score: '78',
            memo: 'my note',
          },
        });
        assert.equal(noted.status, 200, JSON.stringify(noted.data));
        const renamed = await call(`/api/certifications/${String(imported.id)}`, {
          method: 'PUT',
          body: {
            name: 'Other',
            issuer: '한국산업인력공단',
            acquiredDate: '2024-05-17',
            expiryDate: null,
            score: '78',
            memo: null,
          },
        });
        assert.equal(renamed.status, 400);

        answer = earned('85');
        const third = await call('/api/certifications/import-cert-manager', { method: 'POST' });
        assert.deepEqual(third.data['import'], {
          created: 0,
          updated: 1,
          unchanged: 1,
          skipped: 1,
        });
        const after = (await call('/api/certifications')).data['certifications'] as Cert[];
        const updated = after.find((c) => c.id === imported.id);
        assert.equal(updated?.score, '85');
        assert.equal(updated?.memo, 'my note');
        assert.equal(after.length, 3);

        // A rename in Cert Manager keeps the same id, so the row is updated, not added.
        answer = {
          certifications: [
            {
              id: 11,
              name: '정보처리기사 (개정)',
              issuer: '한국산업인력공단',
              passedOn: '2024-05-17',
              score: '85',
            },
          ],
        };
        const fourth = await call('/api/certifications/import-cert-manager', { method: 'POST' });
        assert.deepEqual(fourth.data['import'], {
          created: 0,
          updated: 1,
          unchanged: 0,
          skipped: 0,
        });
        const last = (await call('/api/certifications')).data['certifications'] as Cert[];
        assert.equal(last.length, 3);
        assert.equal(last.find((c) => c.id === imported.id)?.name, '정보처리기사 (개정)');
      },
      { certManager: client },
    );
    await pool.query('DELETE FROM certifications');
  },
);
