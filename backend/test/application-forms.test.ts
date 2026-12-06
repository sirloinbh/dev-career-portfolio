import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { extractPdfText, normalizeText, PdfReadError } from '../src/pdf-text.js';
import { maxAttachmentBytes } from '../src/routes/attachments.js';
import { jpeg, pdf, upload } from './attachment-upload.js';
import { listenForFetch } from './helpers.js';
import { makePdf } from './make-pdf.js';

// #301: the application form routes with a fake pool; the real tables are covered by the integration test.
function fakePool(inserts: unknown[][]) {
  return {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('INSERT')) {
        inserts.push(params);
        return { rowCount: 1, rows: [{ id: 1, filename: params[0], extractedText: params[4] }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  } as unknown as Pool;
}

const formsPath = '/api/application-forms';

test('the text of a PDF comes back line by line', async () => {
  const text = await extractPdfText(
    makePdf(['1. Why do you want to join us?', 'Answer in 500 characters.']),
  );
  assert.equal(text, '1. Why do you want to join us?\nAnswer in 500 characters.');
});

test('a PDF that cannot be parsed is a PdfReadError, and a PDF without text gives empty text', async () => {
  await assert.rejects(extractPdfText(Buffer.from('%PDF-1.7\nnot a pdf')), PdfReadError);
  assert.equal(await extractPdfText(makePdf([])), '');
});

test('normalizing removes NUL, trailing spaces and extra blank lines, and caps the length', () => {
  assert.equal(normalizeText(' a\u0000 \r\n\r\n\r\n\r\nb  \n'), 'a\n\nb');
  assert.equal(Array.from(normalizeText('가'.repeat(60000))).length, 50000);
});

test('uploading a PDF form stores its extracted text', async () => {
  const inserts: unknown[][] = [];
  const { status, data } = await upload(fakePool(inserts), formsPath, {
    name: '지원서.pdf',
    bytes: makePdf(['Motivation (500 chars)']),
  });
  assert.equal(status, 201);
  assert.equal(inserts[0]?.[0], '지원서.pdf');
  assert.equal(inserts[0]?.[1], 'application/pdf');
  assert.equal(inserts[0]?.[4], 'Motivation (500 chars)');
  assert.equal((data['applicationForm'] as { id: number }).id, 1);
});

test('an image form is stored with empty text so the owner can paste it', async () => {
  const inserts: unknown[][] = [];
  const { status } = await upload(fakePool(inserts), formsPath, { name: 'form.jpg', bytes: jpeg });
  assert.equal(status, 201);
  assert.equal(inserts[0]?.[1], 'image/jpeg');
  assert.equal(inserts[0]?.[4], '');
});

test('a PDF without a text layer is accepted with empty text', async () => {
  const inserts: unknown[][] = [];
  const { status } = await upload(fakePool(inserts), formsPath, {
    name: 'scan.pdf',
    bytes: makePdf([]),
  });
  assert.equal(status, 201);
  assert.equal(inserts[0]?.[4], '');
});

test('a broken PDF is refused with a message that says to paste the text', async () => {
  const inserts: unknown[][] = [];
  const { status, data } = await upload(fakePool(inserts), formsPath, {
    name: 'broken.pdf',
    bytes: pdf,
  });
  assert.equal(status, 400);
  assert.equal(data['error'], 'This PDF could not be read. Paste its text instead.');
  assert.equal(inserts.length, 0);
});

test('an unsupported type, an oversized file and a missing file are refused', async () => {
  const inserts: unknown[][] = [];
  const pool = fakePool(inserts);
  const wrong = await upload(pool, formsPath, { name: 'a.pdf', bytes: Buffer.from('MZ exe') });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.data['error'], 'File must be a PDF, PNG, JPEG or WebP');
  const big = await upload(pool, formsPath, {
    name: 'big.pdf',
    bytes: Buffer.concat([pdf, Buffer.alloc(maxAttachmentBytes)]),
  });
  assert.equal(big.status, 400);
  assert.equal(big.data['error'], 'File must be at most 5 MB');
  assert.equal((await upload(pool, formsPath, undefined)).status, 400);
  assert.equal(inserts.length, 0);
});

test('the text edit refuses empty text, too long text and a bad id before any query', async () => {
  const refusing = {
    query: async () => {
      throw new Error('validation should have stopped this request');
    },
  } as unknown as Pool;
  const { server, port } = await listenForFetch(() => createApp(refusing).listen(0, '127.0.0.1'));
  const put = (path: string, body: unknown) =>
    fetch(`http://127.0.0.1:${String(port)}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  try {
    assert.equal((await put(`${formsPath}/1`, { extractedText: '   ' })).status, 400);
    assert.equal((await put(`${formsPath}/1`, { extractedText: 'x'.repeat(50001) })).status, 400);
    assert.equal((await put(`${formsPath}/abc`, { extractedText: 'ok' })).status, 400);
    assert.equal(
      (await put(`${formsPath}/1`, { extractedText: 'ok', applicationId: 0 })).status,
      400,
    );
    assert.equal((await fetch(`http://127.0.0.1:${String(port)}${formsPath}/abc`)).status, 400);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
