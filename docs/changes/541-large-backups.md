# #541 Make a backup with many files exportable and restorable

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/541>

## Purpose

A backup with many files broke at three points: Settings cancelled the export after 30 seconds, nothing said that a file was larger than the import accepts, and the import put every file row into one INSERT under the 10 second statement timeout.

## Changes

- `backend/src/routes/data.ts`: the import sends `attachments` and `application_forms` five rows per statement, like the export reads them.
- `frontend/src/settings-data.ts`, `settings.tsx`: the export has 15 minutes, is saved exactly as the server sent it (no parsing or re-formatting), and shows its size. A file over 100 MB is saved with a warning that Import cannot restore it. A download that was cut off saves nothing.
- `docs/data-format.md`: the limit, the warning and the batch sizes.

## Decisions

- A warning instead of a total quota for stored files: a quota would refuse an upload for the sake of a backup that `pg_dump` covers anyway. Importing files in separate requests would lose the single transaction that keeps a failed import from changing anything.
- The notice after an export shows the file size instead of the number of records, because counting them means parsing the whole file in the browser.

## Verification

- `data-transfer.test.ts`: 12 files go as 5, 5 and 2 rows. `settings.test.tsx`: the exact bytes, the warning, a cut-off export and an unreachable server.
- `data-transfer.integration.test.ts`: the round trip now has 7 more files of 5 MB. It needs a database, so it runs in CI only.
- Prettier, ESLint on the changed files, both typechecks and the two test files passed locally. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API: the file downloads with its size shown, and a cut-off export says so.

## Limits

- In production, nginx must also let a 100 MB import through on every proxy in front of the API. The app's own nginx does; the rest is sirloinbh/project-standards#1821.
