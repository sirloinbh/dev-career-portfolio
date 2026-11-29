# Drop the unused projects.technologies column (#332)

User decision 2026-11-29. #225 moved project technologies into skill links and left the column empty. It is dropped now, and the export, import, search, docs and tests no longer mention it.

| File                                                     | Change                                                                                                                                                                                                   |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/025_drop_projects_technologies.sql` | `DROP COLUMN IF EXISTS technologies` (its CHECKs go with it) and a harmless `CHECK (true)` named `projects_technologies_items`, see below                                                                |
| `backend/src/routes/search.ts`                           | The global search no longer reads the column                                                                                                                                                             |
| `backend/src/routes/data.ts`, `docs/data-format.md`      | `withoutRetiredColumns` removes `technologies` from `projects` rows before the column check, so an older export file still imports                                                                       |
| `backend/test/*`                                         | Unit test for the key removal, DB test that the column is gone and an old export imports, seed without the column; the test of the dropped CHECK (`project-technologies.integration.test.ts`) is removed |
| `frontend/src/list-tools.test.ts`                        | Test title only (projects are searched by their skills' names, as before)                                                                                                                                |

## Why the leftover constraint

`ci-migrate.sh` and the runner apply every older file again after the newest one, and an applied file cannot change (checksum). `011` adds `projects_technologies_items` whenever no constraint with that name exists, and that statement needs the column. Without a constraint of that name, the second pass would fail on a database without the column. 025 therefore leaves a constraint with that name that checks nothing (`CHECK (true)`); 011 then skips its `ALTER`. `014` already skips when the column is missing, and `004` only creates the table when it does not exist. The constraint and the function `projects_technologies_valid` can go once 011 is retired.

## Deploy

The deploy drops a column. It has been empty since 014, so no data is lost. DB integration tests skip locally (no PostgreSQL); CI applies all files twice and runs them.
