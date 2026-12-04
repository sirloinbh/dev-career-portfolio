# #294 Add graduation certificate and transcript files to education

- Issue: [#294](https://github.com/sirloinbh/dev-career-portfolio/issues/294)

## Changes — 2026-11-29

- Migration `027_education_attachments.sql` (renumbered from 020 in #294, see below): `attachments.education_id` (ON DELETE CASCADE) and `kind` (`graduation_certificate`, `transcript`). The owner CHECK now covers three owners (`num_nonnulls(...) = 1`), `kind` is set exactly when `education_id` is, and a partial unique index keeps one file per kind per education. Safe to run twice.
- API: `GET` and `POST /api/educations/:id/attachments`. Upload takes `?kind=`; a missing or unknown kind is a 400. **Decision: a second file of the same kind replaces the first** (delete and insert in one transaction; the CHECK also refuses an education file without a kind, so a failed upload keeps the old file). Lists now include `kind` (null for certification and project files). Download and delete use the existing `/api/attachments/:id` routes.
- Edit education page: two labelled slots, "Graduation certificate" and "Transcript", built on `AttachmentSection` (new `kind` and `title` props; the button reads "Replace file" when the slot is filled).
- Export and import: both columns travel like any other column (no change in `data.ts`; the column check is generic). Documented in `docs/data-format.md`.
- Privacy: the share routes select explicit columns and never read `attachments`, so the files are not on the shared page. No other change there.

## Tests

- `attachments.test.ts`: kind required and validated, delete-then-insert in a transaction, no kind stored for other owners.
- `attachments.integration.test.ts` (CI only, no local DB): one file per kind, replacement, 404s, cascade on delete.
- `data-transfer.integration.test.ts`: an education file seeded and its kind kept through export.
- `attachment-section.test.tsx`: two slots, filtered by kind, replace.

## Renumbered to 027

The file was merged as `020_education_attachments.sql` after `022_application_forms.sql` had been applied in production, so the autodeploy refused it ("A new file sorts before the applied 022_application_forms.sql"). It is now `027_education_attachments.sql`, after the highest file in the repo. Nothing else refers to the old name, and every statement in it is safe to run twice, so a database that already ran it (a developer machine) runs it again without harm.
