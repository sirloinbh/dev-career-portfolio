# #524, #537, #539 Salary filter, focus after a move, AI draft status

Issues: <https://github.com/sirloinbh/dev-career-portfolio/issues/524>, <https://github.com/sirloinbh/dev-career-portfolio/issues/537>, <https://github.com/sirloinbh/dev-career-portfolio/issues/539>

Three small screen cards, in one pull request to save CI runs.

## Changes

- #524: the posting salary filter compares only with the maximum, so a posting with only a minimum ("5,000 or more") stays listed (`frontend/src/posting-filters.ts`).
- #537: after Move to, focus goes to the Move to button of the moved card, or to the page heading when a filter hides the card. It moves only when focus was lost, so a user who went on elsewhere is not pulled back (`frontend/src/applications.tsx`).
- #539: the AI draft panel and the tailored resume have an always-mounted status region that says "Writing the draft…" and "The draft is ready to edit below." (`frontend/src/draft-status.tsx`). The streamed text is outside it.

## Decisions

- The Move to button is found by a `data-move` attribute, not an `id`: the menu component sets the button's `id` and uses it to name the menu.
- The new AI messages are for screen readers only. The visible "Thinking…" stays, hidden from screen readers so that the start is not said twice.
- A stopped or failed run keeps its own visible message and does not say that the draft is ready.

## Verification

- `application-board`, `ai-draft-panel`, `tailor-resume` and `postings` tests, ESLint on the changed files and the frontend typecheck passed locally. The two focus tests fail without the change.
- Real Chrome with the built files and a fake API at 390×844 and 1440×900: with the keyboard, focus was on the moved card's button after a move to another column and within a column, and on the heading when the filter hid the card. The status region showed both messages, with no sideways scroll.
- Bundle: entry 183.1 of 186 KiB, JavaScript total 308.7 of 310 KiB.
- No screen reader was used.
