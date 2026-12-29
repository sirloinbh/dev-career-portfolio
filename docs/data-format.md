# Export and import file format

Settings can download every record as one JSON file (`GET /api/data/export`) and restore the app from such a file (`POST /api/data/import`). User decision 2026-11-27 (#222): an import **replaces all data in one transaction after a confirmation step**; any error leaves the data unchanged; there is no merging.

Each user's import replaces that user's rows only (#509). A row may point only at a row that the file carries. The owner's rows keep the ids of the file; another user's rows get new ids, so they never collide with anyone else's. The `level` section is written and read for the owner only.

The file never says whose rows it holds: the export leaves the `user_id` column out, and the import ignores a `user_id` in the file and gives every row to the user who imports it (#353).

## Shape

```json
{
  "format": "dev-career-portfolio-export",
  "version": 1,
  "exportedAt": "2026-11-27T01:02:03.000Z",
  "tables": {
    "app_settings": [],
    "educations": [{ "id": 1, "school": "...", "created_at": "2026-01-01T00:00:00+00:00" }],
    "careers": [],
    "projects": [],
    "skills": [],
    "certifications": [],
    "applications": [],
    "interviews": [],
    "cover_letter_questions": [],
    "application_status_history": [],
    "project_skills": [],
    "application_projects": [],
    "attachments": [],
    "application_forms": [],
    "resume_drafts": [],
    "branding_links": [],
    "search_notes": [],
    "search_note_follow_ups": [],
    "company_themes": [],
    "application_tailoring": [],
    "application_resume_variants": []
  }
}
```

- `format` and `version` identify the file. A file with another format or version is refused. A change to the columns or their meaning needs a new `version`.
- `tables` has one key per table, in the order a table comes after the tables it points to. Each value is a list of rows. A row is an object whose keys are the database column names (`snake_case`) and whose values are the stored values: text, numbers, `true`/`false`, `null`, dates as `YYYY-MM-DD`, timestamps as ISO 8601 text. Ids and links (`projects.career_id`, `cover_letter_questions.application_id`, `interviews.application_id`, `application_projects.project_id`) are kept as they are, so links survive the round trip.
- Attachments (#227): the `attachments` table is exported like any other, except that the `data` column (the file's bytes, `bytea`) is written as **base64 text**, so one export file restores every uploaded file. On import, `data` must be valid base64 text (anything else is a 400) and is turned back into bytes. Each file is at most 5 MB (about 6.7 MB as base64).
- Attachment owner and kind (#294): a file belongs to exactly one of `certification_id`, `project_id` or `education_id`. A file of an education also has `kind` (`graduation_certificate` or `transcript`); `kind` is `null` for every other file, and an education keeps one file of each kind. Both columns are exported and imported like any other column, so a re-import keeps the files and their kind.
- Application forms (#301): the `application_forms` table (uploaded form file, its extracted or pasted text, optional `application_id`) is exported like attachments: `data` is base64 text and must be valid base64 on import. A form's `application_id` stays as it is, so the link survives the round trip.
- Home page (#452): the one-line introduction, introduction and resume are rows of `app_settings` with the keys `home.headline`, `home.introduction` and `home.resume` (Markdown text), so they travel with the other settings. Each value is 1 to 200, 5000 and 50000 characters (migration 032); a row that breaks this is refused on import.
- Branding links (#298): `branding_links` is exported like any other table (`platform`, `label`, `url`, `sort_order`).
- Cert Manager import (#297): `certifications` has a nullable `cert_manager_id` (the key of the Cert Manager record a row was copied from). It is exported like any column, and a file exported before migration 024 (no such column) still imports: the missing column becomes `null` (#419).
- Search notes (#442): `search_notes` (`note_date`, `title`, `body`) and `search_note_follow_ups` (`search_note_id`, `position`, `text`, `done`) are exported like any other table; the follow-ups come after their notes.
- Company themes (#464): `company_themes` (`application_id`, `homepage_url`, `tokens` and `extracted_tokens` as JSON text (`extracted_tokens` is the first reading of the homepage, or `null` for a theme made by hand; a file made before migration 037 lacks it and still imports), `source_notes` as a list of text) is exported like any other table and comes after `applications`. A file made before #464 has no `company_themes` key and still imports: the table is left empty. Only design tokens are stored, never page text or images.
- Posting requirements (#459): `application_tailoring` (`application_id`, `posting_url`, `source`, `posting_text`, `requirements`, `preferred`, `duties` as JSON lists of text, `fetched_at`) is exported like any other table, after `applications`. A file made before #459 may lack it and imports with the table empty.
- Tailored resume variants (#460): `application_resume_variants` (`application_id`, `body` as Markdown, `coverage` as JSON text holding a list of `item`, `list`, `status`, `evidence`, `projectId`) is exported like any other table, after `applications`. A file made before #460 may lack it.
- Postings and old files (#448): a job posting is an `applications` row in the stage `considering` (#440). The posting columns (`company_group`, `company_size`, `watch`, `fit`, `deadline_kind`, `deadline_time`, `technologies` as a list of text, `salary_min`, `source`, `posting_url`, and the rest) are exported like any other column. A file made before migration 033 lacks them and still imports: the missing columns take their defaults (#419). `search_notes`, `search_note_follow_ups` (before #442) and `company_themes` (before #464), `application_tailoring` (before #459) and `application_resume_variants` (before #460) are the only keys of `tables` that may be missing: such a file imports and leaves those tables empty.
- Resume drafts (#304): `resume_drafts` holds the saved AI draft of a form, one row per question (`application_form_id`, `position`, `question`, `answer`, `ai_written`, `feedback`). `feedback` (#368) is `useful`, `not_useful` or `null`. It is exported like any other table and comes after `application_forms`; a file exported before migration 028 lacks `feedback` and still imports: the missing column becomes `null` (#419).
- Dropped columns (#332): an export made before `projects.technologies` was dropped still has that key in its `projects` rows. The import ignores it (it is removed before the column check), so such a file still restores. A newer file never has it.
- Posting columns (#440): `applications` has the posting columns (`company_group`, `company_size`, `company_kind`, `watch`, `fit`, `deadline_kind`, `deadline_time`, `selection_process`, `test_status`, `experience`, `min_years`, `max_years`, `duties`, `technologies`, `location`, `salary`, `salary_min`, `salary_max`, `salary_tag`, `source`) and the stage `considering`; `application_status_history` accepts it too. They are exported like any column. A file exported before migration 033 lacks them, and still imports: every new column is nullable or has a default (#419).
- Text is UTF-8 JSON, so Korean text survives unchanged.

## What is not in the file

- `audit_log` (history of tool calls) and `schema_migrations` (the migration runner's own table).
- `share_links`, and `user_settings` (each person's own time zone and currency, #493).
- The Level menu tables (#343) are not in `tables`: that object requires every table key, so adding them would refuse files made before them. Their data travels in the optional top-level `level` section instead (see below).

## The `level` section (#345)

An optional top-level key `level` carries the 7 Level tables (`goal_settings`, `goal_metrics`, `level_plans`, `level_results`, `plan_revisions`, `sub_goals`, `goal_links`): `{ "version": 1, "tables": { "<table>": [rows] } }`, written by `exportLevel` in `backend/src/standard/level.ts`. Rows keep their ids. The file `version` stays 1.

- The Level tables are the owner's alone (#353). The owner's export always has the section, in the same snapshot as the other tables; another user's export has none.
- The owner's import is a replace: when the file has the section, the Level rows are deleted and the file's rows are inserted in the same transaction as the other tables (`restoreLevel`, mode `replace`). A file without the section leaves the Level tables unchanged, so older files still load. Another user's import leaves the Level tables unchanged even when the file has the section. A section that is not valid (for example `version` 9) is refused with 400 before anything changes.

## Import rules

1. The file is parsed and checked with Zod first: format, version, that every table is a list of rows, and that every row is an object. Then each row's keys are checked against the table's columns (#419): a key the table does not have is refused; a missing column that is nullable or has a default is allowed (the import leaves it out of the INSERT, so it gets `null` or its default), and a missing column that is `NOT NULL` without a default is refused (`Table skills, row 1: missing column name`). Rows of one table must leave out the same columns.
2. One transaction deletes the importing user's rows from every table in `tables` (`DELETE ... WHERE user_id = <that user>`; other users' rows stay) and inserts the file's rows (the database's own constraints still apply). For the owner, who keeps the file's ids, each id sequence is raised to the highest id when it is behind, and never lowered. Another user's rows take new ids from the sequences, and the links between the rows follow (#509). Any error, including a row the database refuses, rolls the whole transaction back.
3. In the same transaction, the importing user's active share links are revoked (#518): a link names records by id, and the file may put other records at those ids. The answer is `{ imported, revokedShareLinks }`, and the Settings page says how many links were turned off. Create new links after an import.
4. The request body limit for this one route is 100 MB (other routes: 256 kB). That is about 14 files of 5 MB. The export has no limit, so Settings checks the size after the download and warns when the file is larger than the import accepts (#541); `scripts/backup.ps1` and `deploy/backup.sh` have no such limit.

## Streaming (#359)

- Export is written while it is read. One `REPEATABLE READ` snapshot opens a SQL cursor per table, fetches 200 rows at a time (5 for `attachments` and `application_forms`, whose rows hold up to 6.7 MB of base64) and writes each batch to the response, waiting for the socket to drain. The server holds about one batch, not the file. The bytes are the same JSON document, `version` stays 1, and the key order is `format`, `version`, `exportedAt`, `tables`, `level`.
- If the read fails after the first bytes are sent, the connection is cut so the download fails instead of looking like a whole file.
- Import still receives one JSON body (up to 100 MB; no new parser package), but inserts 500 rows per statement (5 for `attachments` and `application_forms`, #541) inside the one transaction, so no statement carries a whole table.
- Settings saves the export exactly as the server sent it, waits up to 15 minutes for it, and saves nothing when the download was cut off (#541).
- Base64 without line breaks (#359): PostgreSQL's `encode(..., 'base64')` wraps lines every 76 characters, which made any file over about 57 bytes fail to re-import (found by the 100-attachment round trip). The export now strips the line breaks, and the import ignores `\r` and `\n` in a base64 column so files exported earlier still restore.
- Not exported: share links (`share_links`), the audit log and the migration table. The Settings page says so. An import revokes the importing user's links (see Import rules).

## Adding a table

`dataTables` in `backend/src/routes/data.ts` lists the exported tables in dependency order. A new table must be added there (or to `skippedTables`); the integration test fails until it is. A new column that is nullable or has a default keeps `version` 1 readable for older files (#419). A new `NOT NULL` column without a default, or a changed meaning, makes older files unreadable, so bump `version` (or give the column a default) when old files must still be accepted.

## Backups

`scripts/backup.ps1` and `deploy/backup.sh` still take `pg_dump` backups of the whole database. The JSON file is for moving data between machines and for restoring without a terminal.
