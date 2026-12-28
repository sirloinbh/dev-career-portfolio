import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { buildTheme } from '../src/theme-tokens.js';
import { withApi } from './helpers.js';

// Share links (#236) with a scripted pool: the route logic, the public/private split and the refusals need no database.
type Call = { sql: string; params: unknown[] };

function scriptedPool(answer: (call: Call) => unknown[]) {
  const calls: Call[] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    const rows = answer({ sql, params });
    return { rows, rowCount: rows.length };
  };
  // The public lookup reads the link in a short transaction (#353); the transaction statements are not recorded.
  const pool = {
    query,
    connect: async () => ({
      query: async (sql: string, params: unknown[] = []) =>
        /^(BEGIN|COMMIT|ROLLBACK|SELECT set_config)/.test(sql) ? { rows: [] } : query(sql, params),
      release: () => undefined,
    }),
  } as unknown as Pool;
  return { pool, calls };
}

const refuseAll = (_req: unknown, res: { status(code: number): { json(body: unknown): void } }) => {
  res.status(401).json({ error: 'unauthorized' });
};

const validToken = 'A'.repeat(43);

test('a malformed token is a 404 and never reaches the database', async () => {
  const { pool, calls } = scriptedPool(() => []);
  await withApi(pool, async (call) => {
    for (const token of ['abc', 'A'.repeat(42), 'A'.repeat(44), `${'A'.repeat(42)}!`]) {
      const { status, data } = await call(`/api/share/${token}`);
      assert.equal(status, 404, token);
      assert.equal(data['error'], 'Share link not found');
    }
  });
  assert.equal(calls.length, 0);
});

test('an unknown or revoked token is a 404', async () => {
  const { pool, calls } = scriptedPool(() => []);
  await withApi(pool, async (call) => {
    const { status } = await call(`/api/share/${validToken}`);
    assert.equal(status, 404);
  });
  const lookup = calls[0];
  assert.match(lookup?.sql ?? '', /revoked_at IS NULL/);
  // Only the hash goes to the database, never the token.
  assert.deepEqual(lookup?.params, [createHash('sha256').update(validToken).digest('hex')]);
});

test('the public route works without a session and returns only the chosen items', async () => {
  const { pool, calls } = scriptedPool(({ sql }) => {
    if (sql.includes('FROM share_links'))
      return [
        { id: 1, label: 'For ACME', items: { projects: [7] }, createdAt: 'x', revokedAt: null },
      ];
    if (sql.includes('FROM projects')) return [{ id: 7, name: 'Orders' }];
    return [];
  });
  await withApi(
    pool,
    async (call) => {
      const shared = await call(`/api/share/${validToken}`);
      assert.equal(shared.status, 200);
      // The link's name is private: it is not in the public answer.
      assert.deepEqual(shared.data, {
        careers: [],
        projects: [{ id: 7, name: 'Orders' }],
        educations: [],
        certifications: [],
        brandingLinks: [],
        companyTheme: null,
        resumeVariant: null,
      });
      assert.equal(shared.headers.get('cache-control'), 'no-store');
      assert.equal(shared.headers.get('referrer-policy'), 'no-referrer');
      assert.match(shared.headers.get('x-robots-tag') ?? '', /noindex/);
      // The query for a kind with no chosen ids never runs.
      assert.equal(calls.filter((c) => c.sql.includes('FROM careers')).length, 0);
      // The project query asks only for the chosen ids and never selects private columns.
      const projects = calls.find((c) => c.sql.includes('FROM projects'));
      assert.deepEqual(projects?.params, [[7]]);
      assert.doesNotMatch(projects?.sql ?? '', /memo/);
    },
    { auth: refuseAll },
  );
});

test('a shared link carries branding links only when they were chosen, and only their public columns', async () => {
  const { pool, calls } = scriptedPool(({ sql }) => {
    if (sql.includes('FROM share_links'))
      return [
        { id: 1, label: 'Links', items: { brandingLinks: [4] }, createdAt: 'x', revokedAt: null },
      ];
    if (sql.includes('FROM branding_links'))
      return [{ id: 4, platform: 'github', label: 'GitHub', url: 'https://github.com/example' }];
    return [];
  });
  await withApi(
    pool,
    async (call) => {
      const shared = await call(`/api/share/${validToken}`);
      assert.equal(shared.status, 200);
      assert.deepEqual(shared.data['brandingLinks'], [
        { id: 4, platform: 'github', label: 'GitHub', url: 'https://github.com/example' },
      ]);
      const query = calls.find((c) => c.sql.includes('FROM branding_links'));
      assert.deepEqual(query?.params, [[4]]);
      // A link made before branding links existed has no such key and shares none.
      assert.equal(calls.filter((c) => c.sql.includes('FROM careers')).length, 0);
    },
    { auth: refuseAll },
  );
});

test('a link made before branding links existed shows an empty list and runs no query for them', async () => {
  const { pool, calls } = scriptedPool(({ sql }) =>
    sql.includes('FROM share_links')
      ? [{ id: 1, label: 'Old', items: { projects: [7] }, createdAt: 'x', revokedAt: null }]
      : [],
  );
  await withApi(
    pool,
    async (call) => {
      const shared = await call(`/api/share/${validToken}`);
      assert.deepEqual(shared.data['brandingLinks'], []);
      assert.equal(calls.filter((c) => c.sql.includes('FROM branding_links')).length, 0);
    },
    { auth: refuseAll },
  );
});

test('the shared page cannot reach any other API: every other route still needs the sign-in', async () => {
  const { pool, calls } = scriptedPool(() => []);
  await withApi(
    pool,
    async (call) => {
      for (const [path, method] of [
        ['/api/projects', 'GET'],
        ['/api/projects', 'POST'],
        ['/api/careers/1', 'PUT'],
        ['/api/share-links', 'GET'],
        ['/api/share-links', 'POST'],
        ['/api/share-links/1/revoke', 'POST'],
        ['/api/share-links/1/restore', 'POST'],
        [`/api/share/${validToken}`, 'POST'],
        [`/api/share/${validToken}`, 'DELETE'],
        ['/api/data/export', 'GET'],
      ] as const) {
        const { status } = await call(path, { method, body: method === 'GET' ? undefined : {} });
        assert.equal(status, 401, `${method} ${path}`);
      }
    },
    { auth: refuseAll },
  );
  assert.equal(calls.length, 0);
});

test('a share link needs a label and at least one valid item', async () => {
  const { pool, calls } = scriptedPool(() => []);
  await withApi(pool, async (call) => {
    const post = (body: unknown) => call('/api/share-links', { method: 'POST', body });
    assert.equal((await post([])).data['error'], 'Request body must be a JSON object');
    assert.equal((await post({ projects: [1] })).data['error'], 'Label is required');
    assert.equal((await post({ label: 'x' })).data['error'], 'Choose at least one item to share');
    assert.equal((await post({ label: 'x', projects: ['1'] })).status, 400);
    assert.equal((await post({ label: 'x', projects: [0] })).status, 400);
    assert.equal(
      (await post({ label: 'x', projects: Array.from({ length: 101 }, (_, i) => i + 1) })).status,
      400,
    );
    assert.equal((await call('/api/share-links/abc/revoke', { method: 'POST' })).status, 400);
  });
  assert.equal(calls.length, 0);
});

test('creating a link returns the token once and stores only its hash', async () => {
  const { pool, calls } = scriptedPool(({ params }) => [
    {
      id: 3,
      label: params[0],
      items: JSON.parse(params[2] as string),
      createdAt: 't',
      revokedAt: null,
    },
  ]);
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/share-links', {
      method: 'POST',
      body: { label: ' Resume ', projects: [2, 2, 5] },
    });
    assert.equal(status, 201);
    const token = data['token'] as string;
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(data['shareLink'], {
      id: 3,
      label: 'Resume',
      counts: { careers: 0, projects: 2, educations: 0, certifications: 0, brandingLinks: 0 },
      companyThemeId: null,
      resumeVariantId: null,
      createdAt: 't',
      revokedAt: null,
    });
    const insert = calls[0];
    assert.equal(insert?.params[1], createHash('sha256').update(token).digest('hex'));
    assert.ok(!JSON.stringify(insert?.params).includes(token));
  });
});

const themeTokens = buildTheme({
  background: '#ffffff',
  foreground: '#111111',
  brand: '#0a5cff',
  radius: 8,
  density: 'normal',
  font: { name: 'Inter', generic: 'sans' },
}).tokens;

test('a link returns only the theme tokens and the variant text it names, never the coverage report', async () => {
  const { pool, calls } = scriptedPool(({ sql }) => {
    if (sql.includes('FROM share_links'))
      return [
        {
          id: 1,
          label: 'For Acme',
          items: { projects: [7] },
          companyThemeId: 5,
          resumeVariantId: 9,
          createdAt: 'x',
          revokedAt: null,
        },
      ];
    if (sql.includes('FROM company_themes')) return [{ tokens: themeTokens }];
    if (sql.includes('FROM application_resume_variants')) return [{ id: 9, body: '# Tailored' }];
    return [];
  });
  await withApi(
    pool,
    async (call) => {
      const shared = await call(`/api/share/${validToken}`);
      assert.equal(shared.status, 200);
      assert.deepEqual(shared.data['companyTheme'], { tokens: themeTokens });
      assert.deepEqual(shared.data['resumeVariant'], { id: 9, body: '# Tailored' });
      assert.deepEqual(calls.find((c) => c.sql.includes('FROM company_themes'))?.params, [5]);
      const variant = calls.find((c) => c.sql.includes('FROM application_resume_variants'));
      assert.deepEqual(variant?.params, [9]);
      assert.doesNotMatch(variant?.sql ?? '', /coverage/);
      assert.match(shared.headers.get('x-robots-tag') ?? '', /noindex/);
    },
    { auth: refuseAll },
  );
});

test('a theme whose stored tokens no longer pass the schema is left out of the public answer', async () => {
  const { pool } = scriptedPool(({ sql }) => {
    if (sql.includes('FROM share_links'))
      return [{ id: 1, label: 'x', items: { projects: [7] }, companyThemeId: 5, createdAt: 'x' }];
    if (sql.includes('FROM company_themes'))
      return [{ tokens: { ...themeTokens, radius: 'url(https://evil.example)' } }];
    return [];
  });
  await withApi(
    pool,
    async (call) => {
      const shared = await call(`/api/share/${validToken}`);
      assert.equal(shared.status, 200);
      assert.equal(shared.data['companyTheme'], null);
      assert.doesNotMatch(JSON.stringify(shared.data), /evil/);
    },
    { auth: refuseAll },
  );
});

test('a link can share only a resume variant, and the ids must be valid', async () => {
  const { pool, calls } = scriptedPool(({ sql, params }) =>
    !sql.includes('INSERT')
      ? [{ ok: 1 }]
      : [
          {
            id: 3,
            label: params[0],
            items: JSON.parse(params[2] as string),
            companyThemeId: params[3],
            resumeVariantId: params[4],
            createdAt: 't',
            revokedAt: null,
          },
        ],
  );
  await withApi(pool, async (call) => {
    const post = (body: unknown) => call('/api/share-links', { method: 'POST', body });
    assert.equal((await post({ label: 'x', companyThemeId: 4 })).status, 400);
    assert.equal((await post({ label: 'x', resumeVariantId: 0 })).status, 400);
    assert.equal((await post({ label: 'x', resumeVariantId: 'a' })).status, 400);
    assert.equal(calls.length, 0);
    const created = await post({ label: 'x', resumeVariantId: 9, companyThemeId: 4 });
    assert.equal(created.status, 201);
    assert.deepEqual(calls.find((c) => c.sql.includes('INSERT'))?.params.slice(3), [4, 9]);
    const link = created.data['shareLink'] as Record<string, unknown>;
    assert.equal(link['companyThemeId'], 4);
    assert.equal(link['resumeVariantId'], 9);
  });
});

test('a theme or variant that does not exist is a 404 and no link is made', async () => {
  const { pool, calls } = scriptedPool(({ sql }) =>
    sql.includes('application_resume_variants') ? [] : [{ '?column?': 1 }],
  );
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/share-links', {
      method: 'POST',
      body: { label: 'x', projects: [1], companyThemeId: 4, resumeVariantId: 99 },
    });
    assert.equal(status, 404);
    assert.equal(data['error'], 'Resume variant not found');
  });
  assert.equal(calls.filter((c) => c.sql.includes('INSERT')).length, 0);
});
