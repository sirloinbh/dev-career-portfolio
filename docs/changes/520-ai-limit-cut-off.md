# #520 Report the AI usage limit and cut-off streams in requirement extraction

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/520>

## Purpose

Reading a posting's requirements ignored the `limit` event of shared-ai and a stream that ended early. Both ended in "The AI answer could not be read as lists. Try again", which invites useless retries.

## Changes

- `backend/src/tailor-ai.ts`: a `limit` event answers 429 with its own message, and a stream that ends without `done` answers 502 "The AI answer was cut off. Try again.", also when the text so far reads as lists.

## Verification

- New cases in `backend/test/tailor.test.ts` with a fake AI service: the limit, half a stream and an empty stream. No real AI request was made.
- Prettier, ESLint on the changed files, the backend typecheck, `tailor.test.ts` and `acting-user.test.ts` (11 tests) passed locally. No screen changed: the tailoring screen already shows the server's message.
