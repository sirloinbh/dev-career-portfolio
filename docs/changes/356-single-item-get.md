# Single-item GET endpoints (#356)

Part of #356 (the backend half). `GET /api/<entity>/:id` for careers, educations, projects, skills, certifications and applications answers with the row the list shows (same column lists; a skill also has its `projects` and `usedMonths`), `404` with the entity's not-found text for an unknown id and `400` for an address that is not an id. They are described in `backend/src/openapi.ts` and `docs/openapi.json` is regenerated. `backend/test/single-item.integration.test.ts` compares each answer with the list row (it needs the database, so CI runs it).

Not done yet: the edit pages (`item-form-page.tsx`, `cover-letter-form.tsx`, `cover-letter-questions.tsx`) still find their row in the list; switching them to a per-id query changes about 17 frontend test files and is the next PR.
