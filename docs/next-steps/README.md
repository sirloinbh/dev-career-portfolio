# Next steps

Last updated: **2026-11-29 (Asia/Seoul)**.

## Do first (the user)

| Order | Task                         | Next action                                                                                                                                                                                             |
| ----- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Connect the AI service       | Make a shared-ai service token, set `AI_SERVICE_TOKENS=dev-career-portfolio:<token>` on the shared-ai server and deploy shared-ai; set `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` in this app's server env |
| 2     | Deploy this app              | Ask for the sub-repository sync (`scripts/push-repositories.ps1`), then deploy. Migrations 020–025 run; 025 drops the empty `projects.technologies` column                                              |
| 3     | Live checks after the deploy | One AI draft from a real form (upload, draft, save, revise); Cert Manager import twice (no duplicates); Branding links on the resume and share page                                                     |
| 4     | Older checks                 | #135 deploy health check, #136 `010_text_limits.sql` on a copy of the production schema, #106 server sign-in, #234 print the Resume page                                                                |

## Waiting

- #62 (epic #69): waits for an upstream release of `eslint-plugin-jsx-a11y-x`.

## Execution boundary

Deploys, syncing the sub-repositories, and creating AWS resources happen only on a separate request. A merge to `main` does not deploy.
