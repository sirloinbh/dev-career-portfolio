# Upload an application form and extract its text (#301)

## What changed

- Migration `022_application_forms.sql`: table `application_forms` (file bytes, filename, content type, size, `extracted_text`, optional `application_id`, timestamps). Same 5 MB and file-type limits as `attachments`. Deleting an application keeps the form and clears the link.
- `backend/src/routes/application-forms.ts`: `GET /api/application-forms` (list with text), `GET /api/application-forms/:id`, `POST /api/application-forms` (multipart `file`), `PUT /api/application-forms/:id` (replace the text, optional `applicationId`), `GET /api/application-forms/:id/file` (download), `DELETE /api/application-forms/:id`. Upload reuses `receiveFile`, `sniffType`, `cleanFilename` and `contentDisposition` from `attachments.ts` (now exported).
- `backend/src/pdf-text.ts`: PDF text extraction with `pdfjs-dist` (decision below). At most 30 pages and 50,000 characters; NUL characters removed.
- Export/import (`routes/data.ts`, `docs/data-format.md`): `application_forms` is exported and imported, its `data` column as base64.
- Resume screen: new "Application form" block (`frontend/src/application-form-upload*.tsx`, one line in `resume.tsx`): upload, extracted text in an editable box ("edit it if it looks wrong"), save, download, delete.

## Decision: PDF text

User decision 2026-11-29: use `pdfjs-dist` directly on the backend, installed with `--ignore-scripts --save-exact` (6.5.438, released 2026-11-01). No OCR. An image or a scanned PDF gets empty text and the screen asks the owner to paste it. `pdfjs-dist` lists `@napi-rs/canvas` as an optional dependency, so the lockfile gained that package and its platform binaries; text extraction does not use it. Word (.docx) and HWP are not supported and the UI says so.

## Behavior notes

- A PDF with no text layer uploads fine with empty text. A PDF that cannot be parsed is a 400 ("This PDF could not be read. Paste its text instead.").
- Saving text needs at least one non-blank character and at most 50,000.

## Tests

- `backend/test/application-forms.test.ts`: extraction, empty text, broken PDF, wrong type, too large, missing file, text validation (fake pool). `backend/test/make-pdf.ts` builds a small PDF by hand.
- `backend/test/application-forms.integration.test.ts` and `data-transfer.integration.test.ts`: full cycle, link handling, export round trip. Need PostgreSQL, so they are skipped locally and run in CI.
- `frontend/src/application-form-upload.test.tsx`.
- Browser check at 390x844 and 1440x900 against a mock API: layout is fine at both sizes, no overflow.
