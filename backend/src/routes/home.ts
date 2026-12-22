import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { userPool } from '../user-scope.js';
import { objectBodyError } from './shared.js';

// The Home page (#452): the owner's one-line introduction, self-introduction and resume, written in Markdown. The page
// is the first menu, and `/` shows it to visitors who are not signed in (docs/decisions/0002-public-home-page.md).
// The three texts live in app_settings under the keys below, so the data export already carries them.

const homeKeys = {
  headline: 'home.headline',
  introduction: 'home.introduction',
  resume: 'home.resume',
} as const;
type HomeField = keyof typeof homeKeys;
const homeFields = Object.keys(homeKeys) as HomeField[];

const homeLimits: Record<HomeField, number> = {
  headline: 200,
  introduction: 5000,
  resume: 50000,
};

/** Optional text that keeps its inner line breaks: surrounding spaces are removed, and a blank value clears it. */
const homeText = (label: string, max: number) =>
  z
    .string({ error: `${label} must be text` })
    .trim()
    .max(max, `${label} must be at most ${String(max)} characters`)
    .nullable()
    .default(null)
    .transform((value) => (value === '' ? null : value));

export const homeInput = z.object(
  {
    // One line: a line break inside it becomes a space.
    headline: homeText('One-line introduction', homeLimits.headline).transform((value) =>
      value === null ? null : value.replace(/\s*[\r\n]+\s*/g, ' '),
    ),
    introduction: homeText('Introduction', homeLimits.introduction),
    resume: homeText('Resume', homeLimits.resume),
  },
  objectBodyError,
);

export const homeResponse = z.object({
  headline: z.string().nullable(),
  introduction: z.string().nullable(),
  resume: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
type Home = z.output<typeof homeResponse>;

async function readHome(pool: Pick<Pool, 'query'>): Promise<Home> {
  // Only the three home keys: app_settings may hold other settings that must never reach the public page.
  const { rows } = await pool.query<{ key: string; value: string; updatedAt: Date }>(
    `SELECT key, value, updated_at AS "updatedAt" FROM app_settings WHERE key = ANY($1::text[])`,
    [Object.values(homeKeys)],
  );
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const home: Home = { headline: null, introduction: null, resume: null, updatedAt: null };
  let latest: Date | null = null;
  for (const field of homeFields) {
    const row = byKey.get(homeKeys[field]);
    if (!row) continue;
    home[field] = row.value;
    if (!latest || row.updatedAt > latest) latest = row.updatedAt;
  }
  home.updatedAt = latest ? latest.toISOString() : null;
  return home;
}

/**
 * The public read. app.ts registers it BEFORE the sign-in guard, next to the share route. It answers GET only, so a
 * visitor can never write. Unlike a share page it may be indexed by search engines (user decision 2026-12-16).
 */
export function registerPublicHomeRoutes(app: Express, pool: Pool, ownerUserId?: string) {
  // A visitor has no user: the page shows the owner's Home, so it is read as the owner (#353).
  const owner = userPool(pool, ownerUserId);
  app.get('/api/home', async (_req, res) => {
    const home = await readHome(owner);
    // Revalidate on every visit, so an edit shows at once; no-referrer like the share page.
    res.set({ 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer' });
    res.json(home);
  });
}

/** Saving the Home page. Registered after the sign-in guard like every other write. */
export function registerHomeRoutes(app: Express, pool: Pool) {
  app.put('/api/home', async (req, res) => {
    const input = homeInput.parse(req.body);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const field of homeFields) {
        const value = input[field];
        // A cleared field removes its row, so the page shows nothing for it instead of an empty block.
        if (value === null) {
          await client.query('DELETE FROM app_settings WHERE key = $1', [homeKeys[field]]);
        } else {
          await client.query(
            `INSERT INTO app_settings (key, value) VALUES ($1, $2)
             ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
             WHERE app_settings.value IS DISTINCT FROM EXCLUDED.value`,
            [homeKeys[field], value],
          );
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    res.json(await readHome(pool));
  });
}
