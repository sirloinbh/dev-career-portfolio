# #525 Return to the filtered list after editing an item

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/525>

## Purpose

Save, Cancel and the back link of an edit or new page went to the bare list address, so the search, filter, sort and postings tab were lost after every item.

## Changes

- The Add and Edit links of every item list carry the list's URL query as history state (`list-item-link.tsx`), and the shared edit and new pages return to it (`list-return.ts`).
- A direct visit has no such state and returns to the plain list.

## Decisions

- History state instead of a return parameter in the address: the edit page keeps its short address, a reload keeps the state, and nobody can craft a link that returns somewhere else.

## Verification

- New tests in `postings.test.tsx`: Save, Cancel, the back link and Add return to the same tab, search and sort; a direct visit returns to the plain list.
- Prettier, ESLint on the changed files, the frontend typecheck and the `postings`, `item-form-page`, `item-list-page` and `applications` tests (41) passed locally. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API: Save, Cancel, and Cancel after a reload of the edit page return to `?tab=watch&fit=high&q=company`. No horizontal overflow.
