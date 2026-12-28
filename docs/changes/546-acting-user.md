# Name the user in shared-ai service calls (#546)

## What changed

- The AI draft, the posting analysis and the Cert Manager import send `actingUser`, the signed-in user's ID, to shared-ai. A local run without sign-in sends no field. No scheduled job calls shared-ai.
- `compose.yaml` passes `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` to the API. Without them these features answer "not connected", as before.
- The AI draft and posting analysis routes stay owner-only.

## Tests

- `backend/test/acting-user.test.ts`: the field is sent for the signed-in user and left out without one.
