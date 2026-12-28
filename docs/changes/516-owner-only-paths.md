# The owner rule covers the AI tools, the AI routes and every spelling of a path (#516, sirloinbh/shared-security#69)

## What changed

- The AI tool routes take the same access rule as `/api`: while the database role skips row-level security, a tool call signed for anyone but the owner is refused with 403, for read and write tools. When the role is isolated, a call runs as its own user and is not marked as the owner's.
- Owner-only paths are compared without regard to letter case, the way Express matches routes.
- `POST /api/ai-draft` and `POST /api/applications/:id/tailoring/read` are owner-only until shared-ai accepts the end user's identity on a service call. Reading the saved tailoring stays open to each user: it calls no AI and holds only their rows.

## Tests

`backend/test/user-scope.test.ts`: owner-only paths in several letter cases, and tool calls for another user.
