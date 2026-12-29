# #540, #542, #545 Ended interviews, public route docs, menu overflow test

Issues: <https://github.com/sirloinbh/dev-career-portfolio/issues/540>, <https://github.com/sirloinbh/dev-career-portfolio/issues/542>, <https://github.com/sirloinbh/dev-career-portfolio/issues/545>

Three small cards without browser code, in one pull request to save CI runs.

## Changes

- #540: the dashboard's upcoming interviews leave out rejected and withdrawn applications (`backend/src/routes/dashboard.ts`).
- #542: `README.md`, the comment in `backend/src/routes/share.ts` and decision 0001 name `GET /api/home` as the second public route. `docs/data-format.md` describes the import per user, `user_id`, and the `level` section for the owner only.
- #545: `e2e/menu-pages.spec.ts` visits `/company-themes`, and a new test fails when the rendered main menu has a page that is not in the list.

## Decisions

- #545 keeps the written list, so each page is still its own named test, and compares it with the rendered menu.
- #542 needed no request to project-standards: the registry summary no longer says "no login". The new text reaches `AGENTS.md` with the standards sync (PR #568).

## Verification

- `dashboard.integration.test.ts` has an interview inside the window for a rejected and for a withdrawn application. It needs a database, so it runs in CI only; so do the e2e tests.
- Prettier and ESLint on the changed files, the backend and e2e typechecks and `dashboard.test.ts` passed locally; the two integration tests in `dashboard.integration.test.ts` were skipped there. No screen code changed, so there was no browser check.
