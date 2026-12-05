import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { listenForFetch } from './helpers.js';

// #304: every refusal here happens before the database, so a pool that throws proves it.
const refusing = {
  query: async () => {
    throw new Error('validation should have stopped this request');
  },
} as unknown as Pool;

const block = { question: 'Why us?', answer: 'Because.', aiWritten: true };

test('a bad draft or id is refused before any query runs', async () => {
  const { server, port } = await listenForFetch(() => createApp(refusing).listen(0, '127.0.0.1'));
  const put = (path: string, body: unknown) =>
    fetch(`http://127.0.0.1:${String(port)}${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const path = '/api/application-forms/1/draft';
  try {
    assert.equal((await put(path, { blocks: [] })).status, 400, 'empty draft');
    assert.equal((await put(path, { blocks: Array(11).fill(block) })).status, 400, '11 blocks');
    assert.equal((await put(path, { blocks: [{ ...block, question: ' ' }] })).status, 400);
    assert.equal(
      (await put(path, { blocks: [{ ...block, question: 'q'.repeat(501) }] })).status,
      400,
    );
    assert.equal(
      (await put(path, { blocks: [{ ...block, answer: 'a'.repeat(5001) }] })).status,
      400,
    );
    assert.equal(
      (await put(path, { blocks: [{ question: 'Q', answer: 'A' }] })).status,
      400,
      'no aiWritten',
    );
    assert.equal(
      (await put(path, { blocks: [{ ...block, feedback: 'great' }] })).status,
      400,
      'feedback must be useful or not_useful',
    );
    assert.equal((await put(path, {})).status, 400);
    assert.equal((await put('/api/application-forms/abc/draft', { blocks: [block] })).status, 400);
    const get = await fetch(`http://127.0.0.1:${String(port)}/api/application-forms/abc/draft`);
    assert.equal(get.status, 400);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
