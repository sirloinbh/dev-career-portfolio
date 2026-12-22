# #353 Stage 2: user_id and row-level security on the tables of user data

- Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/353 (epic sirloinbh/project-standards#1321; also project-standards#1631)
- Branch: `feat/353-user-scope-tables`

## Purpose

Every table of user data gets a `user_id` and a row-level security policy, so one user cannot read or change another's rows. Builds on stage 1 (`app.user_id` set per request, #489).

## Changes

- `database/migrations/040_user_scope.sql`: for 23 tables, adds `user_id` (default: the connection's `app.user_id`, else `'local'`), gives the existing rows to the owner (database setting `app.owner_id`; the file fails and changes nothing when rows exist and it is not set), `NOT NULL`, an index, `ENABLE` and `FORCE ROW LEVEL SECURITY`, and one policy `<table>_user_isolation`. The "one per person" keys now include `user_id`: `skills_name_unique`, `applications_posting_url_key`, `certifications_cert_manager_id_key`, and the primary key of `app_settings` (the Cert Manager import's `ON CONFLICT` and the Home save follow).
- Shared on purpose, no `user_id`: the Level module tables (central module).
- `share_links` has a second policy, `share_links_public_lookup`: a visitor with a link has no user, so the one lookup may read the row whose token hash the request names (`app.share_token_hash`, one transaction). The public share page then reads the records as the person who made the link.
- `backend/src/user-scope.ts`: `dbIsolated`, `accessFromEnv` (refuses to start without `OWNER_USER_ID` when the role skips row-level security), `userScope(access)` (while the role skips it, only the owner is let in; `/level`, `/data/import` and `/certifications/import-cert-manager` are the owner's alone), `userPool` and `runAsUser`, and `toolsAsCaller` (a read AI tool runs as the caller; a write tool already sets the caller in `standard/tools.ts`).
- `backend/src/routes/home.ts`: the public Home page is the owner's (`OWNER_USER_ID`). `GET /api/home` stays public.
- `backend/src/routes/data.ts` (project-standards#1631): the export holds only the signed-in user's rows, never writes `user_id`, and has a Level section only for the owner. The import replaces only the importer's rows (no more `TRUNCATE`), ignores any `user_id` in the file, and never lowers an id sequence.
- `compose.yaml` passes `OWNER_USER_ID`.
- Tests: `user-scope.integration.test.ts` runs as a role that row-level security applies to (user B cannot list, delete or export user A's rows; a visitor reads only the shared link; every table is shared on purpose or has a forced policy), `user-scope.test.ts` has the access, `userPool` and tool cases.

## Before the merge (user steps, in this order)

1. On the server, take a dump as `ubuntu` (see the PR body), then: `ALTER DATABASE career SET app.owner_id = '<owner's shared-auth user id>'`.
2. In `/opt/dev-career-portfolio/.env`: `OWNER_USER_ID=<the same id>`. Without it the new API refuses to start and the deploy rolls back.

## Not done

- Until the database role is one that row-level security applies to (a user step), only the owner can use the API; other accounts get 403. The whole-file import stays the owner's alone: ids in a file can collide with another user's ids, so a per-user import needs an id mapping (follow-up).

## Verification

See the PR body.
