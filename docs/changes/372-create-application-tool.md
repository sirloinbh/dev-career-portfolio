# #372 The create_application AI tool

- `backend/src/ai-tools.ts`: a write tool `create_application` (company name, position, posting link, deadline, notes). A new application always starts as a draft and gets its first status-history row, in the transaction that also writes the audit row (entity `application`, action `create`).
- The same posting link is saved once: a call with a link that already has an application adds nothing and returns that application with `duplicate: true`.
- `backend/src/routes/applications.ts`: `insertApplication` and `findApplicationByPosting` are exported; the `POST /api/applications` route now uses `insertApplication`, so the route and the tool share one insert.
- The tool needs the `dev-career-portfolio:write` scope. shared-ai lets only a caller that names the tool in its `AI_SERVICE_TOKENS` entry call it (shared-ai#59); news-digest#19 is the caller.
- Tests: `backend/test/ai-tools-create-application.test.ts` (draft with history and audit rows, the duplicate link, the write scope and validation).
