import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Pool } from 'pg';

import { testDatabaseUrl, withApi } from './helpers.js';

const url = testDatabaseUrl();

type BrandingLink = { id: number; platform: string; label: string; url: string; sortOrder: number };

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test(
  'branding links are stored in order, updated, reordered and deleted',
  { skip: !url },
  async (t) => {
    const pool = new Pool({ connectionString: url });
    t.after(() => pool.end());
    await pool.query('DELETE FROM branding_links');

    await withApi(pool, async (call) => {
      const add = async (body: Record<string, unknown>) => {
        const response = await call('/api/branding-links', { method: 'POST', body });
        assert.equal(response.status, 201);
        return response.data['brandingLink'] as BrandingLink;
      };

      // Without sortOrder a new link goes last; spaces around the text go.
      const github = await add({
        platform: 'github',
        label: '  GitHub ',
        url: ' https://github.com/example ',
      });
      assert.deepEqual(github, {
        id: github.id,
        platform: 'github',
        label: 'GitHub',
        url: 'https://github.com/example',
        sortOrder: 0,
      });
      const blog = await add({
        platform: 'blog',
        label: '기술 블로그',
        url: 'https://blog.example.com',
      });
      assert.equal(blog.sortOrder, 1);
      const linkedin = await add({
        platform: 'linkedin',
        label: 'LinkedIn',
        url: 'https://www.linkedin.com/in/example',
      });
      assert.equal(linkedin.sortOrder, 2);

      const names = async () => {
        const list = await call('/api/branding-links');
        assert.equal(list.status, 200);
        return (list.data['brandingLinks'] as BrandingLink[]).map((row) => row.label);
      };
      assert.deepEqual(await names(), ['GitHub', '기술 블로그', 'LinkedIn']);

      // An edit without sortOrder keeps the place; with sortOrder it moves.
      const edited = await call(`/api/branding-links/${String(blog.id)}`, {
        method: 'PUT',
        body: { platform: 'other', label: 'Notes', url: 'http://notes.example.com' },
      });
      assert.equal(edited.status, 200);
      assert.deepEqual(edited.data['brandingLink'], {
        id: blog.id,
        platform: 'other',
        label: 'Notes',
        url: 'http://notes.example.com',
        sortOrder: 1,
      });
      const moved = await call(`/api/branding-links/${String(linkedin.id)}`, {
        method: 'PUT',
        body: { platform: 'linkedin', label: 'LinkedIn', url: linkedin.url, sortOrder: 0 },
      });
      assert.equal(moved.status, 200);
      // The same sort_order falls back to the older id.
      assert.deepEqual(await names(), ['GitHub', 'LinkedIn', 'Notes']);

      // Refused edits change nothing; an unknown id is a 404.
      const refused = await call(`/api/branding-links/${String(github.id)}`, {
        method: 'PUT',
        body: { platform: 'github', label: 'GitHub', url: 'javascript:alert(1)' },
      });
      assert.equal(refused.status, 400);
      assert.equal(
        (await call('/api/branding-links/999999999', { method: 'PUT', body: github })).status,
        404,
      );
      assert.deepEqual(await names(), ['GitHub', 'LinkedIn', 'Notes']);

      // The database itself refuses a non-http address and an unknown platform.
      await assert.rejects(
        pool.query(
          `INSERT INTO branding_links (platform, label, url) VALUES ('github', 'x', 'ftp://a')`,
        ),
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO branding_links (platform, label, url) VALUES ('tiktok', 'x', 'https://a')`,
        ),
      );

      assert.equal(
        (await call(`/api/branding-links/${String(github.id)}`, { method: 'DELETE' })).status,
        204,
      );
      assert.equal(
        (await call(`/api/branding-links/${String(github.id)}`, { method: 'DELETE' })).status,
        404,
      );
      assert.deepEqual(await names(), ['LinkedIn', 'Notes']);
    });
  },
);
