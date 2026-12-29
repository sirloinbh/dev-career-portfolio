# Next steps

Last updated: **2026-12-29 (Asia/Seoul)**. Latest day: [docs/daily/2026-12-29.md](../daily/2026-12-29.md).

## Do first (the user)

| Order | Task                                           | Next action                                                                                                                                                       |
| ----- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | #462 Connect the shared AI service             | Follow the steps in the card: the token on the shared-ai server, `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` for this app, a redeploy, then one AI draft on the site  |
| 2     | #447 Import the 2026-12-14 posting spreadsheet | Upload the `.xlsx` once on the Job postings page and check the preview. Do it after #523 is deployed: it fixes how the import reads tests, ranges and merged rows |

## Agent work

Open cards, by priority: `gh issue list --state open`. Most are children of the epics #513 (Correct and forgiving screens) and #514 (Operations and documentation accuracy).

## Later cards (not filed yet)

- Swap each local fallback in `frontend/src/ui-local/` for the design-system version when it ships (ds#117, #118, #119, #120, #121, #122, #124). The table of files is in the [2026-12-06 note](../daily/2026-12-06.md).

## Execution boundary

A merge to `main` is a production deploy: autodeploy deploys every green `main` commit and runs its migrations (the newest is 041). Creating or changing AWS resources happens only on a separate request.
