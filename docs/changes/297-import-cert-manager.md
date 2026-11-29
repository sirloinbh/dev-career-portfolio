# Import earned certifications from Cert Manager (#297)

## What changed

- Migration `024_certifications_cert_manager_id.sql`: nullable `certifications.cert_manager_id` with a unique index (NULLs do not collide), so a re-import finds its row.
- `backend/src/cert-manager-client.ts`: the small client interface the import reads through (`listEarned`), the parser of the `list_earned_certifications` answer (cert-manager#239: name, issuer, passedOn, score or grade, expiresOn), and `notConnectedClient`.
- `POST /api/certifications/import-cert-manager` (`routes/certifications.ts`): in one transaction, a new key is inserted, a known key is updated only when a field differs, and rows without a key (typed by hand) are never touched. The memo of an imported row is never overwritten. The answer is `{ import: { created, updated, unchanged, skipped } }`. When Cert Manager is not connected, unreachable or answers something unreadable it is a 503 with a clear message (the internal error text is not shown).
- `PUT /api/certifications/:id`: for an imported row only the notes can change; a different name, issuer, date or score is a 400 (checked in the UPDATE itself, so there is no gap between check and write).
- Certifications list: an "Import from Cert Manager" section (result text, error text, Try again) and a "From Cert Manager" badge on imported rows. The edit page shows the imported fields read-only (and says why); the notes and the files stay editable.

## Decisions

- User decision 2026-11-29: an import button that copies, not a live read; re-import updates and never duplicates; manual rows untouched.
- Only `certifications` of the tool answer are copied. Online course certificates are not.
- User decision 2026-11-29 (option B): the key is the certification `id` that cert-manager#258 (PR #259, merged) added to each item of the tool answer, stored as `id:<id>`. A rename in Cert Manager updates the row. An item without an id is skipped and counted.
- A missing issuer becomes "Unknown"; an item without a name or a valid pass date is skipped and counted; an expiry earlier than the pass date is dropped.
- The score is the tool's score, or its grade when there is no score.

## The real client

`createCertManagerClient` (`backend/src/cert-manager-client.ts`) calls shared-ai's service-token route (shared-ai#53, merged in #54): `POST {AI_SERVICE_URL}/api/service/tools/cert_manager__list_earned_certifications` with `{ input: { limit: 200 } }` and `Authorization: Bearer <AI_SERVICE_TOKEN>`; the answer is `{ result }`. The hub name follows shared-ai's `hubToolName` (`cert-manager` becomes `cert_manager`, then `__`, then the tool name), checked in `backend/src/hub.ts` on shared-ai main. `server.ts` builds it from the environment; when either value is empty the import answers "Cert Manager is not connected yet". `.env.example` lists the two key names only. Failures (unreachable, 401, other status, unreadable body) become fixed messages: no token, URL or upstream text is shown.

Not tested against the real shared-ai: the token and the deploy are user items, so the tests stub `fetch`. The token value and the env values on the server must be set by the user.

## Tests

- `backend/test/cert-manager-import.test.ts`: parsing, key rules (id only), unreadable answers, 503 states, imported-field refusal with notes allowed, the real client (URL, bearer header, each failure message, no token leak) and the env fallback.
- `backend/test/cert-manager-import.integration.test.ts`: first import, second import with no change, no duplicate, manual row with the same name untouched, memo kept, updated score applied. Needs PostgreSQL: skipped locally, runs in CI.
- `frontend/src/certification-import.test.tsx`: import result and badge, nothing-changed text, unreachable state with Try again, read-only fields, hand-typed rows editable.
- Browser check at 390x844 (list, import error) and 1440x900 (edit page of an imported row) with a mock API: layout fine, no horizontal overflow.
