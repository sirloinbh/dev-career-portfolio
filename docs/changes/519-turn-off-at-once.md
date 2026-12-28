# Turning off a share link takes effect at once (#519)

## What changed

- "Turn off" revokes the link on the server straight away instead of after a 6 second wait.
- Undo calls the new `POST /api/share-links/:id/restore`, which turns the link back on only within one minute of the revoke (409 after that).
- `ui-local/undo-toast.tsx` is removed; the Share screen uses the shared `toastWithUndo`.

## Tests

`frontend/src/share.test.tsx` (the revoke is sent at once, Undo restores), `backend/test/share.test.ts` (sign-in needed) and `share.integration.test.ts` (restore window, needs `TEST_DATABASE_URL`, runs in CI).
