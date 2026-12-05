# Describe branding links once and derive their SQL (#360, step 5 of 5)

Branding links uses the shared entity helper in `backend/src/entity.ts`. This is the last of the five simple entities, so it closes #360.

| File                                   | Change                                                                                                                                                                                                                                                                                                   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routes/branding-links.ts` | Field map for the four columns; the list, create, update and delete handlers come from `registerEntityRoutes`.                                                                                                                                                                                           |
| `backend/src/entity.ts`                | A field may carry `insert` / `update` SQL expressions where `?` stands for its value (branding links: a missing `sortOrder` goes last on create and keeps its place on update). `registerEntityRoutes` gains `key`, `listKey` (answer keys such as `brandingLink`) and `readOne: false` (no `GET /:id`). |
| `backend/test/entity.test.ts`          | Pins the expression placeholders and the undefined-means-NULL behaviour.                                                                                                                                                                                                                                 |

Behaviour is unchanged: same SQL statements, same API output (`brandingLinks`, `brandingLink`, the same 404 text and invalid-id text), `docs/openapi.json` unchanged, existing branding link tests not edited.

## Done when (#360)

- A new column is added in one place for each converted entity: educations, careers, skills, certifications and branding links all define it once in `fields`.
- API output and `docs/openapi.json` are unchanged.
