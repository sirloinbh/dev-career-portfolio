# Next steps

Last updated: **2026-12-06 (Asia/Seoul)**. Latest day: [docs/daily/2026-12-06.md](../daily/2026-12-06.md).

## Do first (the user)

| Order | Task                         | Next action                                                                                                                                                                                                                                                                             |
| ----- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Connect the AI service       | Make a shared-ai service token, set `AI_SERVICE_TOKENS=dev-career-portfolio:<token>` on the shared-ai server and deploy shared-ai; set `AI_SERVICE_URL` in this app's server env and put `AI_SERVICE_TOKEN` in SSM (`/sirloinbh/dev-career-portfolio/ai-service-token`) or the same env |
| 2     | Deploy this app              | Ask for the sub-repository sync (`scripts/push-repositories.ps1`), then deploy. Migrations 020–028 run; 025 drops the empty `projects.technologies` column, 028 adds the nullable `resume_drafts.feedback`                                                                              |
| 3     | Live checks after the deploy | One AI draft from a real form (upload, draft, save, revise); Cert Manager import twice (no duplicates); Branding links on the resume and share page                                                                                                                                     |
| 4     | Decide the QR code           | #402: install a QR package for the share link (needs your OK) or drop the QR code                                                                                                                                                                                                       |
| 5     | Older checks                 | #135 deploy health check, #136 `010_text_limits.sql` on a copy of the production schema, #106 server sign-in, #234 print the Resume page                                                                                                                                                |

## Waiting

- #361 (strictest tsconfig): waits for project-standards#1335; the tsconfig files are managed.
- #353 (per-user data): waits for the user decision project-standards#1319 and for project-standards#1350.

- #62 (epic #69): waits for an upstream release of `eslint-plugin-jsx-a11y-x`.

## Later cards (not filed yet)

- Swap each local fallback in `frontend/src/ui-local/` for the design-system version when it ships (ds#117, #118, #119, #120, #121, #122, #124). The table of files is in the [2026-12-06 note](../daily/2026-12-06.md).

## Execution boundary

Deploys, syncing the sub-repositories, and creating AWS resources happen only on a separate request. A merge to `main` does not deploy.
