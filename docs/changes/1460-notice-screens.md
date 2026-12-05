# project-standards#1460 Message states through the shared Notice

Part of sirloinbh/project-standards#1460 (follows sirloinbh/study-log#633).

## Changes

- `frontend/src/lib/notice-of.ts`: `noticeOf(text, kind)` turns a screen's own message string into a Notice value (no text, no message).
- Seven message paragraphs now use `<Notice notice={noticeOf(...)} />`: `application-form-upload` (2), `application-projects`, `attachment-section`, `dashboard`, `resume-draft-editor`, `resume` (the start note and the print note). State and wording are unchanged.
- `resume.test.tsx`: two assertions find the message by its text, because Notice keeps an empty live region in the page.

## Left as they are

- `project-skill-picker.tsx`: one always-present status line that mixes success and failure in one string.
- The loading regions, the page-count announcements (`item-list-page`, `timeline`, `today`, `cover-letter-*`), `sign-in.tsx`, and the Level screens (managed files).

## Verification

- Format, lint, typecheck pass. Frontend tests pass except `list-toolbar.test.tsx` (careers sort order in Korean), which fails locally on a Korean sort-order assertion, a screen this change does not touch; CI (Linux) is the check.
