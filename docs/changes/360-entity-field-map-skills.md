# Describe skills once and derive their SQL (#360, step 3 of 5)

Skills uses the shared entity helper in `backend/src/entity.ts`.

| File                            | Change                                                                                                                                                                                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/routes/skills.ts`  | Field map for the four columns; the five routes come from `registerEntityRoutes`. The category-ordered list with usage (`listSkills`, kept for the AI tool and the list answer), the single-skill answer with its projects, and the duplicate-name 409 are plugged in through hooks. |
| `backend/src/entity.ts`         | `registerEntityRoutes` hooks: `list` (replaces the list answer; careers now uses it instead of `listBody`), `one` (replaces the `GET /:id` answer) and `guardWrite` (wraps INSERT and UPDATE).                                                                                       |
| `backend/src/routes/careers.ts` | Uses `list` instead of `listBody`; same answer.                                                                                                                                                                                                                                      |
| `backend/test/entity.test.ts`   | Skills: 409 on a duplicate name for create and update, and one skill answers with `projects` and `usedMonths`.                                                                                                                                                                       |

Behaviour is unchanged: same SQL statements, same API output, `docs/openapi.json` unchanged, existing skill and career tests not edited.

Remaining under #360: certifications and branding links (one PR each).
