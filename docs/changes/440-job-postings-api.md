# Postings in applications: new stage and columns (#440, epic #439)

User decision 2026-12-16: job postings are **not** a separate table. A posting on the shortlist is an `applications` row in a new first stage `considering`, before `drafting`, and the spreadsheet's columns are added to `applications`. (An earlier version of this PR added a `job_postings` table; it was replaced.)

## Migration `033_applications_postings.sql`

- `applications.status` and both status columns of `application_status_history` accept `considering`.
- New columns, all nullable or defaulted so existing rows keep working: `company_group`, `company_size` (`large`, `mid_sized`, `small`, `unknown`), `company_kind`, `watch` (`interest`, `similar`), `fit` (`high`, `medium`, `low_to_medium`, `entry_level`, `unverified`), `deadline_kind` (`date` default, `rolling`, `check_posting`), `deadline_time` (time of day, Asia/Seoul), `selection_process`, `test_status` (`none`, `has_test`, `unknown`), `experience`, `min_years`, `max_years`, `duties`, `technologies text[]`, `location`, `salary`, `salary_min`, `salary_max`, `salary_tag`, `source` (`wanted`, `jobkorea`, `company_site`, `headhunter`, `other`).
- The day stays in the existing `deadline` date; `deadline_time` is the optional time. A deadline that is not of kind `date` has neither; a time needs a day. Min/max rules for years and salary. Text limits like other columns.
- Unique index on `posting_url`. If rows already share a link, the index is skipped with a notice so the deploy cannot fail on old data (the API still answers 409 whenever the index exists).
- Safe to run twice.

## API and screens

- `/api/applications` answers and accepts the new fields. They are all optional: a save that leaves a field out (the application form) keeps its stored value; `null` clears a nullable one. The database rules are also explained as 400 (and a duplicate link as 409).
- `technologies` is trimmed, blanks dropped, repeats (any case) kept once.
- The AI tool `create_application` keeps its old input (base fields only).
- Screens keep working: `Considering` is a stage in the form list and a new first board column; the dashboard and Today count only drafting deadlines as before, and the dashboard's "active" count excludes `considering` (not applied yet). The shortlist screen is #441.

## Verification

See the PR. The DB tests run in CI (no local database was available).
