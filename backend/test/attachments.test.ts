import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { maxAttachmentBytes, sniffType } from '../src/routes/attachments.js';
import { cleanFileName } from '../src/standard/files.js';
import { jpeg, pdf, png, upload, webp } from './attachment-upload.js';

// A pool whose owner exists and whose insert echoes the stored values.
function fakePool(inserts: unknown[][]) {
  return {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('SELECT 1')) return { rowCount: 1, rows: [{}] };
      if (sql.startsWith('INSERT')) {
        inserts.push(params);
        return { rowCount: 1, rows: [{ id: 1, filename: params[1], contentType: params[2] }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  } as unknown as Pool;
}

test('the type comes from the first bytes: PDF, PNG, JPEG and WebP only', () => {
  assert.equal(sniffType(pdf), 'application/pdf');
  assert.equal(sniffType(png), 'image/png');
  assert.equal(sniffType(jpeg), 'image/jpeg');
  assert.equal(sniffType(webp), 'image/webp');
  // A RIFF file that is not WebP (a WAV) and a name-only claim are refused.
  assert.equal(
    sniffType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')])),
    undefined,
  );
  assert.equal(sniffType(Buffer.from('RIFF')), undefined);
  assert.equal(sniffType(Buffer.from('MZ executable')), undefined);
  assert.equal(sniffType(Buffer.alloc(0)), undefined);
});

test('a file name loses folders, control and header characters and is capped (#503)', () => {
  assert.equal(cleanFileName('..\\..\\etc/passwd'), 'passwd');
  assert.equal(cleanFileName('a\u0000b\n.pdf'), 'ab.pdf');
  assert.equal(cleanFileName('   '), 'file');
  assert.equal(Array.from(cleanFileName('가'.repeat(300))).length, 100);
});

test('an uploaded name is stored without header characters (#503)', async () => {
  const inserts: unknown[][] = [];
  const { status } = await upload(fakePool(inserts), '/api/certifications/3/attachments', {
    name: ".my 'cert';.PDF",
    bytes: pdf,
  });
  assert.equal(status, 201);
  assert.equal(inserts[0]?.[1], 'my cert.pdf');
});

test('an upload is stored with the sniffed type and a Korean name intact', async () => {
  const inserts: unknown[][] = [];
  const { status, data } = await upload(fakePool(inserts), '/api/certifications/3/attachments', {
    name: '정보처리기사.pdf',
    bytes: pdf,
  });
  assert.equal(status, 201);
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0]?.slice(0, 4), [3, '정보처리기사.pdf', 'application/pdf', pdf.length]);
  assert.equal((data['attachment'] as { contentType: string }).contentType, 'application/pdf');
});

test('a WebP upload is stored as image/webp', async () => {
  const inserts: unknown[][] = [];
  const { status, data } = await upload(fakePool(inserts), '/api/projects/3/attachments', {
    name: 'phone.webp',
    bytes: webp,
  });
  assert.equal(status, 201);
  assert.deepEqual(inserts[0]?.slice(0, 4), [3, 'phone.webp', 'image/webp', webp.length]);
  assert.equal((data['attachment'] as { contentType: string }).contentType, 'image/webp');
});

test('a wrong type is refused even when the name says PDF', async () => {
  const inserts: unknown[][] = [];
  const { status, data } = await upload(fakePool(inserts), '/api/projects/3/attachments', {
    name: 'fake.pdf',
    bytes: Buffer.from('MZ not a pdf'),
  });
  assert.equal(status, 400);
  assert.equal(data['error'], 'File must be a PDF, PNG, JPEG or WebP');
  assert.equal(inserts.length, 0);
});

test('a file over 5 MB is refused and nothing is stored', async () => {
  const inserts: unknown[][] = [];
  const big = Buffer.concat([pdf, Buffer.alloc(maxAttachmentBytes)]);
  const { status, data } = await upload(fakePool(inserts), '/api/projects/3/attachments', {
    name: 'big.pdf',
    bytes: big,
  });
  assert.equal(status, 400);
  assert.equal(data['error'], 'File must be at most 5 MB');
  assert.equal(inserts.length, 0);
});

test('a request without the file field is refused', async () => {
  const inserts: unknown[][] = [];
  const { status } = await upload(fakePool(inserts), '/api/projects/3/attachments', undefined);
  assert.equal(status, 400);
  const wrong = await upload(fakePool(inserts), '/api/projects/3/attachments', {
    name: 'a.pdf',
    bytes: pdf,
    field: 'document',
  });
  assert.equal(wrong.status, 400);
  assert.equal(inserts.length, 0);
});

test('a bad id is refused before any query runs', async () => {
  const refusing = {
    query: async () => {
      throw new Error('validation should have stopped this request');
    },
  } as unknown as Pool;
  const { status } = await upload(refusing, '/api/projects/abc/attachments', {
    name: 'a.pdf',
    bytes: pdf,
  });
  assert.equal(status, 400);
});

// A pool whose owner exists; the statements of the per-kind transaction are recorded in order.
function kindPool(statements: string[], inserts: unknown[][]) {
  const run = async (sql: string, params: unknown[] = []) => {
    statements.push(sql.split(/\s+/)[0] ?? '');
    if (sql.startsWith('SELECT 1')) return { rowCount: 1, rows: [{}] };
    if (sql.startsWith('INSERT')) {
      inserts.push(params);
      return { rowCount: 1, rows: [{ id: 1, kind: params[5] }] };
    }
    return { rowCount: 0, rows: [] };
  };
  return {
    query: run,
    connect: async () => ({ query: run, release: () => undefined }),
  } as unknown as Pool;
}

test('an education file needs a known kind and replaces the file of that kind in one transaction (#294)', async () => {
  const statements: string[] = [];
  const inserts: unknown[][] = [];
  const pool = kindPool(statements, inserts);
  const path = '/api/educations/4/attachments';

  const missing = await upload(pool, path, { name: 'a.pdf', bytes: pdf });
  assert.equal(missing.status, 400);
  assert.equal(missing.data['error'], 'Kind must be graduation_certificate or transcript');
  const unknown = await upload(pool, `${path}?kind=diploma`, { name: 'a.pdf', bytes: pdf });
  assert.equal(unknown.status, 400);
  assert.equal(inserts.length, 0);

  const { status, data } = await upload(pool, `${path}?kind=transcript`, {
    name: '성적증명서.pdf',
    bytes: pdf,
  });
  assert.equal(status, 201);
  assert.equal((data['attachment'] as { kind: string }).kind, 'transcript');
  assert.deepEqual(inserts[0]?.slice(0, 4), [4, '성적증명서.pdf', 'application/pdf', pdf.length]);
  assert.equal(inserts[0]?.[5], 'transcript');
  assert.deepEqual(statements.slice(-4), ['BEGIN', 'DELETE', 'INSERT', 'COMMIT']);
});

test('a certification or project file ignores the kind and stores none (#294)', async () => {
  const inserts: unknown[][] = [];
  const { status } = await upload(
    kindPool([], inserts),
    '/api/projects/3/attachments?kind=transcript',
    { name: 'a.pdf', bytes: pdf },
  );
  assert.equal(status, 201);
  assert.equal(inserts[0]?.[5], null);
});
