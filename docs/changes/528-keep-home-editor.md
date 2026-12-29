# #528 Keep the Home editor mounted when a background refetch fails

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/528>

## Purpose

A failed background refetch replaced the Home form with the error panel and destroyed everything typed. Cancel and a reload did not ask either.

## Changes

- Edit Home shows the error panel only when there is no data. A failed refetch keeps the form.
- The form uses the shared `useUnsavedChanges` guard: Cancel asks when a text was changed, and the browser warns before a reload or a closed tab.

## Decisions

- Home itself and the public page still show the error panel after a failed refetch. Nothing is typed there, and right after a save the old content would look like the save was lost.
- In-app links, such as the back link in the header, are not blocked, as in the item forms (#197).

## Verification

- `home.test.tsx`: typing survives a refetch that fails on window focus (this test fails on the old code), the first load still shows the error, and Cancel and a reload ask only after a change.
