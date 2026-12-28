import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';

test('a share link request is logged without its token', async (t) => {
  const lines: string[] = [];
  for (const level of ['log', 'warn', 'error'] as const) {
    t.mock.method(console, level, (line: unknown) => void lines.push(String(line)));
  }
  const pool = { query: async () => ({ rows: [], rowCount: 0 }) } as unknown as Pool;
  const server = createApp(pool).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const token = 'made-up-share-token';
  await (await fetch(`http://127.0.0.1:${port}/api/share/${token}`)).text();
  await new Promise((resolve) => setImmediate(resolve));
  const logged = lines.filter((line) => line.includes('/api/share/'));
  assert.equal(logged.length, 1);
  assert.ok(!lines.some((line) => line.includes(token)));
});
