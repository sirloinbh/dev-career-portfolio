# #493 Per-user settings and first-run guide

Follows the study-log pilot (study-log#735) for project-standards#1327, now that the per-user data stage (#353) is deployed.

## Changes

- `database/migrations/041_user_settings.sql`: the `user_settings` table (time zone, weight unit, currency; one row per user) with forced row-level security. No backfill: a user who has saved nothing reads the owner's defaults (Seoul, kg, KRW), so nothing changes for the owner.
- `backend/src/app.ts`, `openapi.ts`, `docs/openapi.json`: `GET` and `PUT /api/settings` (`settingsHandlers(pool)` of the synced `backend/src/standard/user-settings.ts`), behind the sign-in guard.
- `backend/src/routes/data.ts`: `user_settings` is listed as a skipped table. It is each person's preference, not a record, so it stays out of the export file and the import.
- `frontend/src/first-run-guide.tsx` (+ test), `app.tsx`: a welcome screen, then the settings form with the browser's time zone filled in, shown only when the server says `saved: false`. "Skip for now" is remembered per browser; a failed load never blocks the app.
- `backend/test/user-settings.integration.test.ts`: defaults, per-user values, 400 on a bad value (needs the test DB; runs in CI).

## Deploy

Autodeploy runs migration 041 (it only creates a table). Rollback: revert the PR; `DROP TABLE user_settings` if wanted.

## Not done

- Using the settings to format dates and money on the screens (the owner's defaults still apply everywhere); a settings page to change them after the first run.
