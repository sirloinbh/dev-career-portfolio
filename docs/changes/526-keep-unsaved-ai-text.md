# #526 Ask before an AI run or version edit discards unsaved text

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/526>

## Purpose

"Draft again", "Write again", "Discard", "Read posting" and "Edit" on a saved version replaced unsaved text at once, and a failed run left nothing behind.

## Changes

- The AI draft panel, the tailored resume screen and the requirements screen use the shared `useUnsavedChanges` guard: they ask before unsaved text is replaced, and the browser warns before a reload or a closed tab.
- An answer that was never saved counts as unsaved, even when it was not edited.
- The previous text stays until the new run succeeds and shows again when the run fails. Retry asks too.
- A saved version cannot be opened during a run (its Edit button is off), so the finished answer cannot replace it.
- "Delete saved draft" asks first. "Undo the last revision" asks when the accepted revision was edited by hand.
- The requirement lists are read-only while a posting is being read, and text boxes are read-only while they are being saved, because the answer replaces them.

## Decisions

- Edit is disabled during a run instead of aborting the run: aborting would throw away the text that is streaming in.
- Stop with text already received replaces the previous text, as before (#368); the question was asked when the run started. Stop with nothing received brings the previous text back.
- After a failed re-run the previous text is shown instead of the incomplete new answer.
- In-app links are still not blocked, as in the item forms (#197): `BrowserRouter` has no blocker.

## Verification

- New tests in `ai-draft-panel.test.tsx`, `tailor-resume.test.tsx` and `tailor.test.tsx` cover the questions, keep editing, a failed run, Edit during a run and the browser warning.
