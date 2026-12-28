# The share link name stays with the owner (#517)

## What changed

- `GET /api/share/:token` no longer returns the link name.
- The public page heading is "Shared portfolio" for every link, and the Share screen preview shows that heading. The field "Name of the link (only you see it)" now matches what visitors see.

## Decision

A fixed neutral heading rather than a second "page title" field: it needs no migration and nothing new to fill in. A visible title field can be added later if wanted.

## Tests

`backend/test/share.test.ts` (public answer) and `frontend/src/share.test.tsx` (page heading and preview).
