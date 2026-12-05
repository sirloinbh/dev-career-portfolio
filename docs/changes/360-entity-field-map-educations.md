# Describe educations once and derive their SQL (#360, step 1 of 5)

`educations.ts` listed its columns three times (SELECT list, INSERT, UPDATE) and repeated the not-found and delete handlers, with rows typed `Record<string, unknown>`. This adds a small shared helper and converts educations first, with its tests unchanged. Careers, skills, certifications and branding links follow, one PR each.

| File                                | Change                                                                                                                                                                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/entity.ts` (new)       | `defineEntity({ table, label, fields })` builds the SELECT list, INSERT and UPDATE from one map of input key to column (`{ column, number: true }` casts `numeric` to `float8`). Typed rows (`Row<Input>`), 404 handling in `get`/`update`/`remove`. `registerEntityRoutes` mounts the five standard routes. |
| `backend/src/routes/educations.ts`  | The input schema is unchanged. The entity is defined with a nine-line field map; `listEducations` (used by the AI tool) now calls `education.list`; the five handlers are `registerEntityRoutes`.                                                                                                            |
| `backend/test/entity.test.ts` (new) | Pins the generated SQL and values, the 404 messages, the optional `LIMIT` and the `updated_at` switch.                                                                                                                                                                                                       |

## Behaviour

Unchanged: the SQL text produced for educations is the same statements as before, the API output and `docs/openapi.json` are unchanged, and `educations.test.ts` and `educations.integration.test.ts` are not edited.

## How to add a column to a converted entity

Add it to the Zod input and to the `fields` map. `defineEntity` requires every input key, so a missing key does not compile.

## Remaining under #360

careers, skills, certifications, branding links (one PR each). Careers and projects share the `lockPortfolio` helper in DB tests.
