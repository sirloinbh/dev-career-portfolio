# #566 Show an AI draft that was cut off as unfinished

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/566>

## Purpose

shared-ai adds `stopped` (`max_tokens` or `refusal`) to its `done` event when Claude did not finish (shared-ai#108). This app ignored it, so half an answer looked like a finished draft that could be saved.

## Changes

- The browser stream (`frontend/src/ai-draft.ts`) treats a `done` with `stopped` as a failed answer. The AI draft, the tailored resume and "Revise with AI" then use their existing failure path: a message, Retry, and no Save or Accept.
- The tailored resume screen now shows the text that arrived before a failure, marked as incomplete, as the AI draft panel already did.
- The requirement extraction (`backend/src/tailor-ai.ts`) answers 502 "The AI did not finish its answer" for such an answer.

## Decisions

- A cut-off answer is read-only instead of an editable draft with a warning: a saved draft has no "unfinished" mark, so saving it would store it as finished.
- When an earlier draft is on the screen, it comes back after a cut-off run, as after any failed run (#526).
- `lib/ai-chat.ts` is a centrally managed file without the field in its type, so the field is read in this app's own code.

## Verification

- New tests with fake cut-off answers in `ai-draft.test.ts`, `ai-draft-panel.test.tsx`, `tailor-resume.test.tsx` and `backend/test/tailor.test.ts`. No real AI request was made.
- Passed locally: Prettier, ESLint on the changed files, both typechecks and the four changed test files, one at a time. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API: a cut-off resume shows the message, the "incomplete" text and Retry, and no Save; Retry with a finished answer opens the editor. No horizontal overflow.
- Review round 1 (self-review): a `done` after a `limit` or `error` event would have cleared the failure; fixed.
