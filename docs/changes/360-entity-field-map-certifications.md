# Describe certifications once and derive their SQL (#360, step 4 of 5)

Certifications uses the shared entity helper in `backend/src/entity.ts`.

| File                                   | Change                                                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routes/certifications.ts` | Field map for the six written columns; `cert_manager_id` is a read-only column; the five routes come from `registerEntityRoutes`. The Cert Manager import route and its transaction are unchanged. |
| `backend/src/entity.ts`                | `defineEntity` options `readOnlyColumns` (selected, never written), `updateWhere` (extra UPDATE condition) and `whenUpdateMissed` (the error to throw when the UPDATE changed no row).             |
| `backend/test/entity.test.ts`          | Pins the three options: the INSERT leaves out the read-only column, and a refused UPDATE throws the given error.                                                                                   |

The rule that a row copied from Cert Manager only accepts a notes change stays in the same SQL condition, and its 404 versus 400 answers are unchanged.

Behaviour is unchanged: same SQL statements, same API output, `docs/openapi.json` unchanged, existing certification tests not edited.

Remaining under #360: branding links.
