# #583 Return focus to Save after a failed save

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/583>

## Purpose

After a failed save without a field message, focus should return to the Save button. It was sometimes lost, and a test failed now and then because of it.

## Cause

The screen itself lost focus; the test was right. `useServerForm` called `focus()` in the next animation frame after it asked React to enable Save again. When the frame came before React's render, the button was still disabled, and a disabled button takes no focus. Nothing tried again.

## Changes

- `frontend/src/form-state.tsx`: an effect moves the focus, so it always runs after the render that enables the button. The first field with a message uses the same effect.
- `frontend/src/form-state.test.tsx`: a test in which every animation frame comes before the render, with two failed saves in a row. It fails with the old code. The old test is unchanged.

## Verification

- Real Chrome with the built files and a fake API, failed saves on the new skill form that left focus on the page body:

  | Screen, CPU                            | Before   | After    |
  | -------------------------------------- | -------- | -------- |
  | 1440×900, normal speed                 | 2 of 100 | 0 of 100 |
  | 1440×900, 6 times slower               | 31 of 40 | 0 of 46  |
  | 390×844, 6 times slower                | 29 of 42 | 0 of 46  |
  | 390×844, 6 times slower, field message | 0 of 25  | 0 of 29  |

- `form-state.test.tsx` passed 30 of 30 repeated runs, two processes at once. Prettier, ESLint on the changed files and the frontend typecheck passed.
- Bundle: entry 183.1 of 186 KiB, JavaScript total 308.8 of 310 KiB.
