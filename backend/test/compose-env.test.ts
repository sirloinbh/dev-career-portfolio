import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');

// Read by the backend but on purpose not in the compose api environment.
const NOT_IN_COMPOSE: Record<string, string> = {
  NODE_ENV: 'set in backend/Dockerfile',
  AUTH_DISABLED: 'local runs only; it turns the sign-in off',
  SHUTDOWN_TIMEOUT_MS: 'the default fits docker stop; tests shorten it',
};

/** The variable names under services.api.environment. */
function composeApiNames(compose: string) {
  const api = /^ {2}api:\n((?: {4}.*\n|\s*\n)+)/m.exec(compose)?.[1] ?? '';
  const environment = /^ {4}environment:\n((?: {6}.*\n)+)/m.exec(api)?.[1] ?? '';
  return new Set([...environment.matchAll(/^ {6}([A-Z][A-Z0-9_]*):/gm)].map((m) => m[1]));
}

/** Each variable read as env['NAME'] or env.NAME (process.env too), with the file that reads it. */
function backendReads() {
  const reads = new Map<string, string>();
  for (const file of readdirSync(new URL('backend/src/', root), {
    recursive: true,
    encoding: 'utf8',
  })) {
    if (!file.endsWith('.ts')) continue;
    const path = file.replaceAll('\\', '/');
    const code = read(`backend/src/${path}`).replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '');
    for (const m of code.matchAll(/\benv(?:\.|\[['"])([A-Z][A-Z0-9_]*)/g))
      reads.set(m[1] ?? '', path);
  }
  return reads;
}

test('every variable the backend reads is in the compose api environment (#521)', () => {
  const names = composeApiNames(read('compose.yaml'));
  const reads = backendReads();
  // Guards against a pattern that silently matches nothing.
  assert.ok(names.has('DATABASE_URL') && reads.has('DATABASE_URL'));
  assert.ok(reads.has('AI_SERVICE_URL') && reads.has('AI_SERVICE_TOKEN'));
  const missing = [...reads]
    .filter(([name]) => !names.has(name) && !(name in NOT_IN_COMPOSE))
    .map(([name, path]) => `${name} (read in backend/src/${path})`);
  assert.deepEqual(missing, [], 'add these to services.api.environment in compose.yaml');
});

test('a missing owner id stops compose with its name, and .env.example lists it (#543)', () => {
  assert.match(read('compose.yaml'), /^ {6}OWNER_USER_ID: \$\{OWNER_USER_ID:\?[^}]+\}$/m);
  assert.match(read('.env.example'), /^OWNER_USER_ID=$/m);
});
