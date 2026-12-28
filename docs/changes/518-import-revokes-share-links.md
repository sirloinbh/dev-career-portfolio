# A data import turns off the active share links (#518)

## What changed

- `POST /api/data/import` revokes the importing user's active share links inside the import transaction and answers `revokedShareLinks`.
- The Settings page says so in the confirmation and in the result, and `docs/data-format.md` records the rule.

## Tests

`backend/test/data-transfer.integration.test.ts` (an active link answers 404 after the import, another user's link stays on; needs `TEST_DATABASE_URL`, runs in CI) and `frontend/src/settings.test.tsx`.
