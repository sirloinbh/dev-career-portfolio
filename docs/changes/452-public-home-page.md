# Open on a public Home page with my introduction and resume (#452)

Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/452 (epic #451). Decision record: [0002](../decisions/0002-public-home-page.md).

## Purpose

The first menu was Today, and every address sent a visitor without a session to the sign-in. The owner wants the app to open on their one-line introduction, self-introduction and resume, and visitors who are not signed in to see that page.

## User decisions (2026-12-16)

- Show both the email and the phone number on the public page.
- Store the texts in the database and edit them in the app.
- Allow search engines to index the public Home page (share pages stay noindex).

## Changes

| Area     | Files                                                                                                   | Change                                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | `database/migrations/032_home_settings.sql`                                                             | Length limits for the `app_settings` rows `home.headline` (1–200), `home.introduction` (1–5000), `home.resume` (1–50000). No new table: `app_settings` is already in the data export.             |
| API      | `backend/src/routes/home.ts`, `backend/src/app.ts`, `backend/src/openapi.ts`, `docs/openapi.json`       | Public `GET /api/home` (before the sign-in guard, reads only the three keys); `PUT /api/home` behind the guard, trims each text, deletes the row of a blank text, one transaction                 |
| Screens  | `frontend/src/home.tsx`, `frontend/src/home-data.ts`, `frontend/src/visitor.ts`, `frontend/src/app.tsx` | Home is the first menu (`/`) with an Edit button; `/home/edit` edits the three Markdown texts; Today moves to `/today`; a signed-out visitor at `/` sees the public Home page with a Sign in link |
| Menu     | `frontend/src/app.tsx`                                                                                  | Phone tabs: Home, Today, Profile, Letters (Resume moves to More); an unknown address falls back to Home                                                                                           |
| Docs     | `docs/decisions/0002-public-home-page.md`, `docs/data-format.md`                                        | Second public route; home keys in the export                                                                                                                                                      |

## Verification

### Commit "feat: open on a public Home page with my introduction and resume (#452)"

Tests added or changed:

- `backend/test/home.test.ts`: the public read works without a session, asks only for the three home keys, and is not `noindex`; PUT, POST, DELETE and PATCH without a session are 401 and reach no query; saving is one transaction (blank text deletes its row); too long or non-text values are 400 with field messages; answers match the OpenAPI response schema.
- `backend/test/home.integration.test.ts`: save, read back, clear, other `app_settings` rows never reach the page, and the migration 032 limit refuses an empty home text. Needs `career_test`.
- `frontend/src/home.test.tsx`: Markdown rendering and heading levels, the empty state, a failed load, editing with PUT and returning to Home, a field error under its field.
- `frontend/src/app.test.tsx`: Home is the first menu and Today is at `/today`; an unknown address falls back to Home; the phone tabs and More list; a signed-out visitor at `/` gets the public page with a Sign in link and no redirect; at `/careers` the visitor is still sent to sign-in; a failed session check at `/` still shows the public page; the signed-in owner gets Home with Edit.
- `e2e/menu-pages.spec.ts`: `/today` and `/home/edit` join the width check.

Commands run on Windows (local, no Docker, no test database):

| Command                                                                               | Result                                                                                                     |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm run format:check`, `npm run lint`, `npm run contract:check`, `npm run typecheck` | Pass                                                                                                       |
| `npm run test -w backend`                                                             | 270 tests: 210 pass, 58 skipped (DB integration, no `TEST_DATABASE_URL`), 2 fail in `server-start.test.ts` |
| `npm run test -w frontend`                                                            | 1203 tests: 1199 pass, 3 skipped, 1 fails (`list-toolbar.test.tsx`, Korean vs Latin sort order)            |
| `npm run test:skills`, `npm run build`                                                | Pass                                                                                                       |

The 3 failures happen on unchanged `origin/main` on the same PC too (checked by setting this change aside and re-running them): the server-start tests expect exit code 0 after SIGINT, which Windows does not give, and the sort test depends on the Windows collation. CI on Linux is the check for them. The DB integration tests (including the new one) were skipped locally and run in CI.

Browser check: the built frontend served with a mock API (`/api/home` answering sample Korean resume text, `/api/me` signed in on `localhost` and 401 on `career.daysofme.com`, mapped to 127.0.0.1 in Chrome), at 390x844 and 1440x900. Owner view: Home is marked first in the menu, Edit is shown, the edit page fits. Public view: no app shell, Sign in link, no Edit. No horizontal scroll and no page errors at either size. The first run broke Korean words mid-word on the phone; `break-keep` on the content fixed it. Not checked against a real database or the real sign-in.

## Limits and follow-up

- The shared Markdown component has no tables or raw HTML, so the `<table>` blocks in the owner's `resume.md` must be written as lists before pasting.
- The content is entered after the deploy at `/home/edit`; nothing personal is committed.

### Commit "fix: review round 1 for the Home page (#452)"

Review round 1 (separate reviewer, read-only) found no blocking issues and five suggestions:

| Finding                                                                                           | Action                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The one-line introduction was a multi-line field, so a line break could be stored inside the `h1` | Now a single-line input with a counter; the API also turns line breaks in it into one space. Test: `a line break inside the one-line introduction becomes a space` |
| Home was not marked in the menu on `/home/edit`                                                   | `activePaths: ['/home/edit']`. Test: `Home stays marked in the menu on its edit page`                                                                              |
| The empty public page showed "Dev Career Portfolio" twice                                         | The empty public page's heading is now "Coming soon"                                                                                                               |
| A signed-in owner at `/` makes two `/api/me` checks                                               | Kept: already recorded in decision 0002; sharing one check would change the managed `sign-in.tsx`                                                                  |
| Confirm that indexing and the contact details are intended                                        | Already recorded as user decisions in 0002; no change                                                                                                              |

Verification: `eslint` on the changed files, `npm run typecheck`, `npm run format:check`, backend `home.test.ts` and `openapi.test.ts` (15 pass), frontend `home.test.tsx` and `app.test.tsx` (21 pass), `npm run openapi` (no change to `docs/openapi.json`). Browser check re-run with the rebuilt frontend at 390x844 and 1440x900: no horizontal scroll, no page errors, the single-line field and the marked Home item look right.

### Commit "fix: review round 2 for the Home page (#452)"

Review round 2 (separate reviewer, whole diff and round 1 fixes) found no blocking issues. It confirmed that the headline length check runs before the line-break fold, so the API is never looser than the migration 032 check, that no fixture breaks the new constraint, and that the e2e smoke test still finds an `h1` at `/` on localhost.

| Finding                                                                                                                                          | Action                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| suggestion (non-blocking): the single-line field's counter was not linked to it and did not mark it over the limit, unlike the Textarea counters | The counter is in the field's `aria-describedby`, says "N over the limit", and sets `aria-invalid`. Test: `the one-line introduction counter is linked to the field and marks it over the limit` |
| nitpick (non-blocking): the counter counts the raw text, before the server trims                                                                 | Kept: it can only warn early, never let too much through                                                                                                                                         |

Verification: `eslint` and Prettier on the changed files, `npm run typecheck`, frontend `home.test.tsx` and `app.test.tsx` (22 pass). The review loop stops here: two rounds and no blocking findings.

### Commit "test: clean up before closing the pool in the Home integration test (#452)"

CI (Linux, with `career_test`) failed the new `home.integration.test.ts` with "Cannot use a pool after calling end on the pool": the test registered `pool.end()` as an after hook before the hook that deleted its rows, and after hooks run in the order they are added. Now one hook deletes the rows and then closes the pool. The test itself had passed its checks; only the clean-up failed. Locally: `eslint`, Prettier, `npm run typecheck` pass; the test is skipped without a test database, so CI is the check.

### Commit "chore: keep the home keys and limits private to their module (#452)"

CI `verify` failed only at `npm run knip`: `homeKeys` and `homeLimits` in `backend/src/routes/home.ts` were exported but used only inside that file. They are module constants now. Locally: `npm run knip` reports no unused exports, `npm run typecheck` passes. All tests had passed in that CI run (backend and frontend `fail 0`, e2e pass).

### Merge commit "Merge origin/main into feat/452-public-home-page"

`main` gained the search notes (#442, PR #454) while this PR was open, and GitHub stopped running CI on the conflicting PR. Conflicts were only in append-only lists: route registration in `backend/src/app.ts` and the operation table in `backend/src/openapi.ts` (both sides kept). `docs/openapi.json` took main's version and was regenerated (55 paths). Locally: Prettier check, `npm run typecheck`, `npm run lint`, `npm run knip` (no unused exports), backend `home`, `openapi`, `search-notes`, `sign-in` tests (20 pass), frontend `app`, `home`, `search-note` tests (27 pass).

### Commit "chore: renumber the home settings migration to 032 (#452)"

CI `verify` refused `029_home_settings.sql` at `.standards/migration-order.mjs`: a new migration must sort after the newest one on main, which is now `031_search_notes.sql` (#442). Renamed to `032_home_settings.sql` (the file content is unchanged and it was never applied anywhere), and the references in this record, decision 0002 and `docs/data-format.md` were updated. Locally `node .standards/migration-order.mjs` reports 0 errors.
