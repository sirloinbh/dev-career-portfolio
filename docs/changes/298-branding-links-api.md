# Add the branding links data model and API (#298)

The owner's SNS and web links (LinkedIn, GitHub, YouTube, blog, X, Instagram, other) now have a table and CRUD routes. The Branding page (#299) and the resume and shared page (#300) build on them.

| File                                                                        | Change                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/021_branding_links.sql`                                | New table: `platform` (7 values), `label` (1-60), `url` (`^https?://`, max 500), `sort_order` (>= 0), timestamps                                                                                                                                                        |
| `backend/src/routes/branding-links.ts`                                      | `GET/POST /api/branding-links`, `PUT/DELETE /api/branding-links/:id`. The list sorts by `sort_order`, then `id`. A new link without `sortOrder` goes last; an edit without it keeps its place. A non-http link is a 400 with "Link must start with http:// or https://" |
| `backend/src/app.ts`, `backend/src/openapi.ts`, `docs/openapi.json`         | Route mounted and documented                                                                                                                                                                                                                                            |
| `backend/src/routes/data.ts`, `docs/data-format.md`                         | `branding_links` is exported and imported                                                                                                                                                                                                                               |
| `backend/test/branding-links*.test.ts`, `data-transfer.integration.test.ts` | Validation tests (invalid URL, unknown platform, label, order), a DB test for ordering, edit, delete and constraints, and the table seeded in the round-trip test                                                                                                       |

Reordering uses `sortOrder` on `PUT`; no separate reorder route.

DB integration tests skip locally (no PostgreSQL) and run in CI.
