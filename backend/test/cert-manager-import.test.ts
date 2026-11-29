import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import {
  type CertManagerClient,
  CertManagerUnavailableError,
  parseEarnedAnswer,
} from '../src/cert-manager-client.js';
import { listenForFetch } from './helpers.js';

// #297: the Cert Manager answer here is a made-up copy of the tool shape in cert-manager#239.
const answer = {
  today: '2026-11-29',
  certifications: [
    {
      name: '정보처리기사',
      issuer: '한국산업인력공단',
      category: 'it',
      passedOn: '2024-05-17',
      score: 78,
      grade: null,
      expiresOn: null,
      daysUntilExpiry: null,
    },
    {
      name: 'OPIc',
      issuer: 'ACTFL',
      category: 'language',
      passedOn: '2023-03-01',
      score: null,
      grade: 'IH',
      expiresOn: '2025-03-01',
      daysUntilExpiry: -273,
    },
  ],
  courseCertificates: [
    { title: 'Course', provider: 'Site', completedOn: '2024-01-01', credentialUrl: null },
  ],
};

test('the tool answer becomes importable items; score falls back to grade; course certificates are ignored', () => {
  const { items, skipped } = parseEarnedAnswer(answer);
  assert.equal(skipped, 0);
  assert.deepEqual(items, [
    {
      externalId: '정보처리기사|한국산업인력공단',
      name: '정보처리기사',
      issuer: '한국산업인력공단',
      acquiredDate: '2024-05-17',
      expiryDate: null,
      score: '78',
    },
    {
      externalId: 'OPIc|ACTFL',
      name: 'OPIc',
      issuer: 'ACTFL',
      acquiredDate: '2023-03-01',
      expiryDate: '2025-03-01',
      score: 'IH',
    },
  ]);
});

test('an id in the answer is the key, and unusable items are counted instead of guessed', () => {
  const { items, skipped } = parseEarnedAnswer({
    certifications: [
      { id: 7, name: 'A', issuer: null, passedOn: '2024-01-02' },
      { name: 'No date', issuer: 'X', passedOn: null },
      { name: '  ', issuer: 'X', passedOn: '2024-01-02' },
      { name: 'Dup', issuer: 'X', passedOn: '2024-01-02' },
      { name: 'Dup', issuer: 'X', passedOn: '2020-01-02' },
      { name: 'Early expiry', issuer: 'X', passedOn: '2024-01-02', expiresOn: '2023-01-01' },
    ],
  });
  assert.equal(items[0]?.externalId, 'id:7');
  assert.equal(items[0]?.issuer, 'Unknown');
  assert.equal(skipped, 3);
  assert.deepEqual(
    items.map((item) => item.name),
    ['A', 'Dup', 'Early expiry'],
  );
  assert.equal(items[2]?.expiryDate, null, 'an expiry before the pass date is dropped');
});

test('an answer of the wrong shape is "cannot read", not a crash', () => {
  assert.throws(() => parseEarnedAnswer({ certifications: 'no' }), CertManagerUnavailableError);
  assert.throws(() => parseEarnedAnswer(null), CertManagerUnavailableError);
});

async function post(certManager: CertManagerClient | undefined) {
  const noDb = {
    query: async () => {
      throw new Error('the import must stop before the database');
    },
  } as unknown as Pool;
  const { server, port } = await listenForFetch(() =>
    createApp(noDb, { certManager }).listen(0, '127.0.0.1'),
  );
  try {
    const response = await fetch(
      `http://127.0.0.1:${String(port)}/api/certifications/import-cert-manager`,
      { method: 'POST' },
    );
    return { status: response.status, data: (await response.json()) as { error: string } };
  } finally {
    server.close();
    await once(server, 'close');
  }
}

test('without a connection, or when Cert Manager fails, the import answers 503 with a clear message', async () => {
  const notConnected = await post(undefined);
  assert.equal(notConnected.status, 503);
  assert.equal(notConnected.data.error, 'Cert Manager is not connected yet');

  const down = await post({ listEarned: () => Promise.reject(new Error('ECONNREFUSED 10.0.0.5')) });
  assert.equal(down.status, 503);
  assert.equal(down.data.error, 'Cert Manager could not be reached. Try again later');
  assert.ok(!down.data.error.includes('10.0.0.5'), 'the internal error is not shown');

  const unreadable = await post({
    listEarned: () =>
      Promise.reject(
        new CertManagerUnavailableError('Cert Manager sent an answer this app cannot read'),
      ),
  });
  assert.equal(unreadable.data.error, 'Cert Manager sent an answer this app cannot read');
});

test('an imported certification refuses changes to its imported fields but accepts the notes', async () => {
  // The fake database applies the UPDATE's guard the way PostgreSQL does: it updates only when the imported fields
  // are unchanged.
  const row = {
    name: 'OPIc',
    issuer: 'ACTFL',
    acquiredDate: '2023-03-01',
    expiryDate: null,
    score: 'IH',
  };
  const updates: unknown[][] = [];
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('UPDATE')) {
        const same =
          params[1] === row.name &&
          params[2] === row.issuer &&
          params[3] === row.acquiredDate &&
          params[4] === row.expiryDate &&
          params[5] === row.score;
        if (!same) return { rows: [], rowCount: 0 };
        updates.push(params);
        return { rows: [{ id: 3, memo: params[6] }], rowCount: 1 };
      }
      return { rows: [{}], rowCount: 1 };
    },
  } as unknown as Pool;
  const { server, port } = await listenForFetch(() => createApp(pool).listen(0, '127.0.0.1'));
  const put = (body: object) =>
    fetch(`http://127.0.0.1:${String(port)}/api/certifications/3`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...row, memo: null, ...body }),
    });
  try {
    const renamed = await put({ name: 'Renamed' });
    assert.equal(renamed.status, 400);
    assert.match(((await renamed.json()) as { error: string }).error, /comes from Cert Manager/);
    assert.equal((await put({ score: 'AL' })).status, 400);
    assert.equal((await put({ expiryDate: '2030-01-01' })).status, 400);
    assert.equal(updates.length, 0);
    const notes = await put({ memo: 'Renew in 2025' });
    assert.equal(notes.status, 200);
    assert.equal(updates.length, 1);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
