# Extract requirements and preferred qualifications from a posting (#459)

| File                                                                | Change                                                                                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/034_application_tailoring.sql`                 | `application_tailoring`: one record per application (posting text, three lists as JSON, source, time)                                 |
| `backend/src/tailor-ai.ts`                                          | Asks shared-ai for one whole answer (joins the `text` events); finds the JSON object in the answer                                    |
| `backend/src/routes/tailor.ts`                                      | `GET/PUT /api/applications/:id/tailoring`, `POST .../tailoring/read` (reads the link or pasted text, asks the AI, saves nothing)      |
| `backend/src/app.ts`, `openapi.ts`, `docs/openapi.json`             | Registration and operations                                                                                                           |
| `backend/src/routes/data.ts`, `docs/data-format.md`                 | `application_tailoring` in `dataTables`; optional in an import, so a file from before #459 still loads                                |
| `frontend/src/tailor.tsx`, `tailor-data.ts`, `app.tsx`, `pages.tsx` | Screen `/applications/:id/tailor`: Read posting, Paste text, three editable lists (add, remove, reorder), Save                        |
| Tests                                                               | `tailor.test.ts` (fake AI, fake page reader, fake pool), `tailor.integration.test.ts`, `tailor.test.tsx`, data-transfer tests updated |
