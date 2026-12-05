# Describe careers once and derive their SQL (#360, step 2 of 5)

Careers uses the shared entity helper from `backend/src/entity.ts` (added for educations in #406).

| File                            | Change                                                                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/routes/careers.ts` | Field map for the eight columns; `listCareers` (used by the AI tool) calls `career.list`; the five handlers are `registerEntityRoutes`. The list answer still adds `today` and `experience` through the new `listBody` option. |
| `backend/src/entity.ts`         | `registerEntityRoutes` takes an optional `listBody` for lists that answer more than `{ <plural>: rows }`.                                                                                                                      |
| `backend/test/entity.test.ts`   | A test that `GET /api/careers` still answers `careers`, `today` and `experience`.                                                                                                                                              |

Behaviour is unchanged: same SQL statements, same API output, `docs/openapi.json` unchanged, existing career tests not edited.

Remaining under #360: skills, certifications, branding links (one PR each).
