# Present the AI draft with a thinking state, streaming text, Stop, regenerate and feedback (#368)

The AI draft panel shows a thinking indicator until the first words arrive, streams the answer in with a caret, and shows what stored data the AI read as pills. Stop now keeps the text received so far as an editable draft. Each answer has Regenerate (a fresh version shown next to the old one, applied only on Accept, with the existing undo) and a Useful / Not useful mark that is saved with the draft.

| File                                                | Change                                                                       |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| `frontend/src/ai-draft-panel.tsx`                   | Thinking indicator, streaming text, context pills, Stop keeps the text       |
| `frontend/src/resume-draft-editor.tsx`              | Regenerate button, feedback buttons, streaming text in the revise box        |
| `frontend/src/resume-draft-data.ts`                 | `feedback` on a block and in the dirty check                                 |
| `frontend/src/ui-local/*`                           | `thinking-indicator`, `streaming-text`, `context-pills`, `response-feedback` |
| `database/migrations/028_resume_draft_feedback.sql` | `resume_drafts.feedback` (`useful`, `not_useful` or NULL)                    |
| `backend/src/routes/resume-drafts.ts`               | Accepts, stores and returns `feedback`                                       |
| `docs/data-format.md`, `docs/openapi.json`          | The new column and field                                                     |

## Decisions

- User decision 2026-12-05: build now with local fallbacks (design-system#124).
- `regenerate-response` has no separate file: it is a button of the existing revise box (same stream, same Accept and undo).
- Migration 028 is additive (nullable column, no data dropped). An export file from before 028 that has resume draft rows is refused by the strict column check on import, as with #297; an empty `resume_drafts` still imports.
- The notice "It is not saved yet" stays; Stop and Regenerate never save.

## Tests

- `ai-draft-panel.test.tsx`: thinking state, Stop keeps text, tool pills, Regenerate needs Accept, feedback saved and shown after reload.
- `backend/test/resume-drafts*.test.ts`: bad feedback refused; feedback stored and read back (integration runs in CI).

## Browser check (2026-12-05)

- 390×844 (mock streaming API): Thinking… until the first words, then the text streams in; "Read from your data: Projects" pill; Stop keeps the received text as an editable draft with the notice "Stopped…"; Useful / Not useful, Revise with AI and Regenerate show under each answer.
- 1440×900: the Resume page renders with the same panel (no layout change).
