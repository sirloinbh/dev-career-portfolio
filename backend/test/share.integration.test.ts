import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { buildTheme } from '../src/theme-tokens.js';
import { lockPortfolio, testDatabaseUrl, withApi } from './helpers.js';

// Share links (#236) against a real database: the choice of items, revoking and the 404s. Skipped without TEST_DATABASE_URL.
const url = testDatabaseUrl();

test(
  'a link returns only its chosen items, and a revoked link returns 404',
  { skip: !url },
  async (t) => {
    await lockPortfolio(t);
    const pool = new Pool({ connectionString: url });
    const chosen = await pool.query<{ id: number }>(
      `INSERT INTO projects (name, start_date, summary) VALUES ('Shared project', '2024-01-01', 'visible') RETURNING id`,
    );
    const other = await pool.query<{ id: number }>(
      `INSERT INTO projects (name, start_date, summary) VALUES ('Private project', '2024-02-01', 'hidden') RETURNING id`,
    );
    const education = await pool.query<{ id: number }>(
      `INSERT INTO educations (school, major, degree, status, start_date, memo)
     VALUES ('Some University', 'CS', 'bachelor', 'graduated', '2014-03-02', 'private memo') RETURNING id`,
    );
    t.after(async () => {
      await pool.query('DELETE FROM share_links WHERE label = $1', ['integration']);
      await pool.query('DELETE FROM projects WHERE id = ANY($1::bigint[])', [
        [chosen.rows[0]?.id, other.rows[0]?.id],
      ]);
      await pool.query('DELETE FROM educations WHERE id = $1', [education.rows[0]?.id]);
    });
    // Hooks run in the order they were added, so the pool closes after the cleanup above.
    t.after(() => pool.end());

    await withApi(pool, async (call) => {
      const created = await call('/api/share-links', {
        method: 'POST',
        body: {
          label: 'integration',
          projects: [chosen.rows[0]?.id],
          educations: [education.rows[0]?.id],
        },
      });
      assert.equal(created.status, 201);
      const token = created.data['token'] as string;

      const shared = await call(`/api/share/${token}`);
      assert.equal(shared.status, 200);
      const text = JSON.stringify(shared.data);
      assert.match(text, /Shared project/);
      assert.match(text, /Some University/);
      assert.doesNotMatch(text, /Private project/);
      assert.doesNotMatch(text, /private memo/);

      const listed = await call('/api/share-links');
      assert.ok(!JSON.stringify(listed.data).includes(token), 'the list never holds a token');

      const link = created.data['shareLink'] as { id: number };
      const revoked = await call(`/api/share-links/${String(link.id)}/revoke`, { method: 'POST' });
      assert.equal(revoked.status, 200);
      assert.ok((revoked.data['shareLink'] as { revokedAt: string | null }).revokedAt);
      assert.equal((await call(`/api/share/${token}`)).status, 404);
      // Undo (#519): a link revoked a moment ago can be turned back on, an older revocation cannot.
      const restore = () =>
        call(`/api/share-links/${String(link.id)}/restore`, { method: 'POST' });
      assert.equal((await restore()).status, 200);
      assert.equal((await call(`/api/share/${token}`)).status, 200);
      await call(`/api/share-links/${String(link.id)}/revoke`, { method: 'POST' });
      await pool.query(
        `UPDATE share_links SET revoked_at = now() - interval '2 minutes' WHERE id = $1`,
        [link.id],
      );
      assert.equal((await restore()).status, 409);
      assert.equal((await call(`/api/share/${token}`)).status, 404);
      assert.equal(
        (await call('/api/share-links/999999999/restore', { method: 'POST' })).status,
        404,
      );
      // Revoking again keeps the first revocation time and still answers 200.
      assert.equal(
        (await call(`/api/share-links/${String(link.id)}/revoke`, { method: 'POST' })).status,
        200,
      );
      assert.equal(
        (await call('/api/share-links/999999999/revoke', { method: 'POST' })).status,
        404,
      );
    });
  },
);

test(
  'a link shares only the branding links it names, in the owner order',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    const added = await pool.query<{ id: number }>(
      `INSERT INTO branding_links (platform, label, url, sort_order) VALUES
         ('github', 'integration second', 'https://github.com/example', 1),
         ('blog', 'integration first', 'https://blog.example.com', 0),
         ('x', 'integration private', 'https://x.com/example', 2)
       RETURNING id`,
    );
    t.after(async () => {
      await pool.query('DELETE FROM share_links WHERE label = $1', ['integration links']);
      await pool.query(`DELETE FROM branding_links WHERE label LIKE 'integration %'`);
    });
    // Hooks run in the order they were added, so the pool closes after the cleanup above.
    t.after(() => pool.end());

    await withApi(pool, async (call) => {
      const [second, first] = added.rows;
      const created = await call('/api/share-links', {
        method: 'POST',
        body: { label: 'integration links', brandingLinks: [second?.id, first?.id] },
      });
      assert.equal(created.status, 201);
      const shared = await call(`/api/share/${created.data['token'] as string}`);
      assert.equal(shared.status, 200);
      assert.deepEqual(
        (shared.data['brandingLinks'] as { label: string }[]).map((link) => link.label),
        ['integration first', 'integration second'],
      );
      assert.doesNotMatch(JSON.stringify(shared.data), /integration private/);
    });
  },
);

test(
  'a link returns only the theme and the variant it names, and a revoked link returns 404',
  { skip: !url },
  async (t) => {
    await lockPortfolio(t);
    const pool = new Pool({ connectionString: url });
    const { tokens } = buildTheme({
      background: '#ffffff',
      foreground: '#111111',
      brand: '#0a5cff',
      radius: 8,
      density: 'normal',
      font: { name: 'Inter', generic: 'sans' },
    });
    const application = await pool.query<{ id: number }>(
      `INSERT INTO applications (company_name, status) VALUES ('integration share', 'drafting') RETURNING id`,
    );
    const applicationId = application.rows[0]?.id;
    const themes = await pool.query<{ id: number }>(
      `INSERT INTO company_themes (homepage_url, tokens) VALUES
         ('https://named.example.com', $1), ('https://other.example.com', $1) RETURNING id`,
      [JSON.stringify(tokens)],
    );
    const variants = await pool.query<{ id: number }>(
      `INSERT INTO application_resume_variants (application_id, body, coverage) VALUES
         ($1, 'Named variant text', '[{"item":"secret gap"}]'), ($1, 'Other variant text', '[]') RETURNING id`,
      [applicationId],
    );
    t.after(async () => {
      await pool.query('DELETE FROM share_links WHERE label = $1', ['integration theme']);
      await pool.query('DELETE FROM company_themes WHERE homepage_url LIKE $1', [
        'https://%.example.com',
      ]);
      await pool.query('DELETE FROM applications WHERE id = $1', [applicationId]);
    });
    // Hooks run in the order they were added, so the pool closes after the cleanup above.
    t.after(() => pool.end());

    await withApi(pool, async (call) => {
      const [named, other] = themes.rows;
      const [variant] = variants.rows;
      const created = await call('/api/share-links', {
        method: 'POST',
        body: {
          label: 'integration theme',
          companyThemeId: named?.id,
          resumeVariantId: variant?.id,
        },
      });
      assert.equal(created.status, 201);
      const token = created.data['token'] as string;
      const shared = await call(`/api/share/${token}`);
      assert.equal(shared.status, 200);
      assert.deepEqual(shared.data['companyTheme'], { tokens });
      assert.deepEqual(shared.data['resumeVariant'], {
        id: variant?.id,
        body: 'Named variant text',
      });
      const text = JSON.stringify(shared.data);
      assert.doesNotMatch(text, /Other variant text|secret gap|other\.example|named\.example/);
      assert.match(shared.headers.get('x-robots-tag') ?? '', /noindex/);

      // Deleting the theme keeps the link working without it (no foreign key, so the data import can still empty the tables).
      await pool.query('DELETE FROM company_themes WHERE id = $1', [named?.id]);
      const without = await call(`/api/share/${token}`);
      assert.equal(without.status, 200);
      assert.equal(without.data['companyTheme'], null);
      assert.ok(without.data['resumeVariant']);

      const missing = await call('/api/share-links', {
        method: 'POST',
        body: {
          label: 'integration theme',
          projects: [],
          companyThemeId: other?.id,
          resumeVariantId: 999999999,
        },
      });
      assert.equal(missing.status, 404);

      const link = created.data['shareLink'] as { id: number };
      await call(`/api/share-links/${String(link.id)}/revoke`, { method: 'POST' });
      assert.equal((await call(`/api/share/${token}`)).status, 404);
    });
  },
);
