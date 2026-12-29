# #538 Count every open stage in the today_summary tool

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/538>

## Purpose

`today_summary` (the figures the shared home screen shows) said "No open applications" when every application was past Submitted, and its link opened the public Home page.

## Changes

- `backend/src/today-summary.ts` counts the stages between Submitted and an ended status (documents passed, first and second interview, offer) as "In progress", and the summary is empty only when no open stage has an application.
- The headline names only the stages that have applications, for example "2 submitted, 1 in progress".
- `path` is `/today`.

## Decisions

- `considering` is not counted: it is a posting on the shortlist, not an application yet, and an imported spreadsheet can hold hundreds.

## Verification

- `today-summary.test.ts` covers the texts. `dashboard.integration.test.ts` checks the counts against rows in each of the nine statuses; it needs a database, so it runs in CI only.
- Prettier, ESLint on the changed files, the backend typecheck and `today-summary.test.ts` passed locally. No screen of this app changed, so there was no browser check.
