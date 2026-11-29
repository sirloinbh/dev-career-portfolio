# Edit, save and revise AI drafts (#304)

## What changed

- Migration `023_resume_drafts.sql`: table `resume_drafts` (one row per question of an application form: `position`, `question`, `answer`, `ai_written`, timestamps). Deleting the form deletes its draft. Limits are the cover letter ones: 10 blocks, 500-character question, 5000-character answer.
- `backend/src/routes/resume-drafts.ts`: `GET`, `PUT` (replaces the whole list in one transaction) and `DELETE` on `/api/application-forms/:id/draft`. Export/import (`routes/data.ts`, `docs/data-format.md`) and the OpenAPI table include it.
- A finished AI draft is now a set of editable answers (`frontend/src/resume-draft-editor.tsx`): text boxes with a character counter, an "AI-written" marker, "Save draft" with a saved time, "Unsaved changes" text, a browser warning before a reload or closed tab loses edits, and "Delete saved draft". A saved draft is loaded again on every visit.
- "Revise with AI" on each answer: the owner types an instruction (for example "shorter" or "add my Redis project"), the new text streams in next to the current one, and the answer changes only on Accept. Discard drops it, and "Undo the last revision" restores the text before an accepted revision. A failed or cut-off revision shows the message and Retry.
- A form can be linked to an application from its card (a select under the form's name, saved at once), so a saved draft is tied to its application through the form.

## Decisions

- The issue allowed reusing `cover_letter_questions` when a form is linked to an application and a `resume_drafts` table otherwise. One table is used in both cases: the draft belongs to the form, and the form carries the optional `application_id`. This avoids two storage paths and a copy step. It can be copied into the cover letter later if wanted.
- The inline editor does not use `useServerForm`: that hook is for item pages with navigation and Cancel. The editor has its own dirty check and `beforeunload` warning with the same rule (#197).
- Revising uses the same `DraftStream` as drafting, so the open transport choice from #303 applies to both.

## Tests

- `backend/test/resume-drafts.test.ts` (refusals before the database) and `resume-drafts.integration.test.ts` (save, order, replace, delete, cascade) plus the export round trip in `data-transfer.integration.test.ts`. The DB tests need PostgreSQL, so they are skipped locally and run in CI.
- `frontend/src/ai-draft-panel.test.tsx`: save, reload, edit, unsaved warning, save error, revise accept, discard, undo, failed revise and Retry, delete. `application-form-upload.test.tsx`: linking a form.
- Browser check at 390x844 and 1440x900 with a mock API holding a saved draft: layout fine, no horizontal overflow. The Revise box needs a live AI stream and is covered by the stub tests.
