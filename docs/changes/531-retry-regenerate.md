# #531 Make Retry work after a failed Regenerate

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/531>

## Purpose

Regenerate passes its own instruction, which is not in the instruction field. Retry read the empty field, so it did nothing.

## Changes

- `frontend/src/resume-draft-editor.tsx` remembers what the last run asked, and Retry asks the same again. "Revise again" still uses the text in the field.

## Verification

- New test in `ai-draft-panel.test.tsx`: a failed Regenerate, then Retry, sends the same request a second time.
- Prettier, ESLint on the changed files, the frontend typecheck and `ai-draft-panel.test.tsx` (22 tests) passed locally. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API: Retry after a failed Regenerate shows the fresh answer.
