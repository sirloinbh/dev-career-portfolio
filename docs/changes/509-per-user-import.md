# Per-user import with id mapping (#509)

## What changed

- `POST /api/data/import` is no longer the owner's alone. It replaces the signed-in user's rows and turns off that user's share links only. While the database role skips row-level security, only the owner is let in, as for every route.
- A row may point only at a row the file carries, for every user.
- The owner's import keeps the ids of the file, as before. Another user's rows get new ids from the table's own sequence, and the references (project ids in a resume coverage report included) follow them.
- The `level` section of a file is read for the owner only. No migration.

## Tests

- `backend/test/data-ids.test.ts`: renumbering and refused references.
- `backend/test/user-scope.integration.test.ts`: another user imports a copy of a file and the first user's rows stay; the reference list matches the database's foreign keys (needs `TEST_DATABASE_URL`).
