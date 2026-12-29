# #529 Extend unsaved-input protection to interviews, tags and calendar picks

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/529>

## Purpose

The interview form dropped typed notes on Cancel or on another round's Edit. A removed tag, a day picked in the calendar and a picked suggestion raise no change event, so Cancel and a reload did not ask.

## Changes

- `useServerForm` takes the form's state as `value` and counts the form as changed when it differs from the first (or last saved) value. All item forms pass it. A change event and `markDirty` still count as before.
- The interview form asks with the shared unsaved-changes dialog before Cancel or another round's Edit discards input, and the browser warns before a reload. Edit on the round that is already open does nothing. Cancel is off while a save runs.

## Decisions

- The state is compared instead of calling `markDirty` in every setter, so a new picker cannot be forgotten.

## Verification

- New tests in `form-state.test.tsx`, `project-form.test.tsx` and `interview-section.test.tsx`.
- Prettier, ESLint on the changed files, the frontend typecheck and the eight form test files passed locally, one at a time. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API: Edit on another round asks and Keep editing keeps the notes, Discard closes the form, and a day picked in the calendar makes Cancel ask. No horizontal overflow.
