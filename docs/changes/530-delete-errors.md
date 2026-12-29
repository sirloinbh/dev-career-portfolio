# #530 Report failed deletes of files, forms, interviews and AI drafts

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/530>

## Purpose

Deleting a file, an application form or an interview showed nothing when the request failed, and a row that was already gone kept the question open forever.

## Changes

- The four deletes use the shared `deleteItem` helper: a failure shows a message and keeps the question open for another try, a 404 counts as deleted, and a success is confirmed.
- PR #558 (#526) had already added the confirmation before "Delete saved draft" and a message on failure. That message now comes from the helper too, so all four places behave the same.

## Decisions

- A failed draft delete shows the helper's message above the open question instead of the editor's notice below it: the open dialog covers the notice.

## Verification

- One new test per place: a failing delete, then a 404.
- Prettier, ESLint on the changed files, the frontend typecheck and the four changed test files (45 tests) passed locally, one at a time. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API: a failed interview delete shows the message above the open question. No horizontal overflow.
