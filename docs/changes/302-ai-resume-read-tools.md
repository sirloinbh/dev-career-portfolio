# Read-only AI tools for careers, educations, projects and certifications (#302)

## What changed

- `backend/src/ai-tools.ts`: four new read-only tools next to `list_skills`: `list_careers`, `list_educations`, `list_projects` and `list_certifications` (access and action `read`; entities `career`, `education`, `project`, `certification`). Each takes the same `limit` input (1 to 200, default 50).
- `routes/careers.ts`, `educations.ts`, `projects.ts`, `certifications.ts`: each list query moved into an exported `listCareers`, `listEducations`, `listProjects` and `listCertifications` function with an optional `limit`. The routes call them without a limit, so `GET /api/...` answers and queries are unchanged.
- The tools return the same resume columns as the routes. Attachments and application data are not part of those columns, so none is returned.
- shared-ai picks tools up from `GET /internal/tools` at runtime, so no shared-ai change is needed.

## Tests

- `backend/test/ai-tools.test.ts` (new): with a fake pool, each tool runs its table query in the route order, passes `limit`, and rejects `limit` 201.
- `backend/test/ai-tools.integration.test.ts`: the tool list names all five tools; seeded rows come back newest first and `limit` cuts the result. This needs PostgreSQL, so it is skipped locally (no `TEST_DATABASE_URL`) and runs in CI.
