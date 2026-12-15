# Job postings table and API (#440, epic #439)

The shortlist spreadsheet's postings get their own table, separate from `applications` (the recommended option of #439; the user's answer is recorded in the PR before merge).

## Final columns (`job_postings`, migration `030_job_postings.sql`)

| API field (camelCase)                      | Column                          | Rule                                                                                                                      |
| ------------------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `company`, `position`                      | `company`, `position`           | required, at most 100                                                                                                     |
| `companyGroup`, `companyKind`              | `company_group`, `company_kind` | optional text (100, 50)                                                                                                   |
| `companySize`                              | `company_size`                  | `large`, `mid_sized`, `small`, `unknown` (default `unknown`)                                                              |
| `watch`, `fit`                             | `watch`, `fit`                  | `interest` or `similar`; `high`, `medium`, `low_to_medium`, `entry_level`, `unverified`; both nullable                    |
| `deadlineKind`                             | `deadline_kind`                 | `date`, `rolling`, `check_posting` (default `check_posting`)                                                              |
| `deadlineDate`, `deadlineTime`             | `deadline_at` (timestamptz)     | day `YYYY-MM-DD` and optional `HH:MM`, Asia/Seoul. Required only for `date`, refused for the other kinds. No time = 00:00 |
| `selectionProcess`, `experience`, `duties` | text columns                    | optional                                                                                                                  |
| `testStatus`                               | `test_status`                   | `none`, `has_test`, `unknown` (default)                                                                                   |
| `minYears`, `maxYears`                     | `min_years`, `max_years`        | whole numbers 0-60, min <= max                                                                                            |
| `technologies`                             | `technologies text[]`           | trimmed, blanks dropped, repeats (any case) kept once, at most 30                                                         |
| `memo`, `location`, `salary`, `salaryTag`  | text columns                    | optional                                                                                                                  |
| `salaryMin`, `salaryMax`                   | `salary_min`, `salary_max`      | whole numbers in 만원, min <= max                                                                                         |
| `source`                                   | `source`                        | `wanted`, `jobkorea`, `company_site`, `headhunter`, `other` (default `other`)                                             |
| `postingUrl`                               | `posting_url`                   | http/https, unique (a second row with the same link answers 409); blank is NULL                                           |
| `status`                                   | `status`                        | `considering` (default), `skipped`                                                                                        |

The table has the same text-limit CHECK constraints as the other tables, plus CHECKs for the deadline rule, the min/max rules and the web address. The migration is safe to run twice (checked).

## Routes

`GET /api/job-postings` (newest first), `GET`, `PUT`, `DELETE` on `/api/job-postings/:id`, `POST /api/job-postings`. Answers use the keys `jobPostings` / `jobPosting`. The raw `deadline_at` moment is never sent. All are in the OpenAPI table (`docs/openapi.json` regenerated).

## Backup

`job_postings` is in `dataTables` and `docs/data-format.md`. Its key is optional in the import schema, so backups made before this change still import (the replace leaves the table empty). Without this, every existing backup would have been refused.

## Verification

- Unit tests `backend/test/job-postings.test.ts`: required text, pick lists, deadline kind rule, min/max rules, link scheme, bad id.
- Integration tests (`job-postings.integration.test.ts`, `data-transfer.integration.test.ts`) against a local PostgreSQL 17 `career_test` with all migrations applied: create, defaults, trimming, Seoul deadline round trip (stored `2026-12-19T15:00Z` for `2026-12-20`), update, switch to rolling clears the moment, delete, 409 on a duplicate link, database refuses a bad deadline or years order; old backup without the table still imports. Re-running `npm run db:migrate` reports no pending migrations.
- `npm run check`: see the PR.

## Limits

No screens yet (#441). The 00:00 deadline rule is built as "no time = 00:00" and is confirmed in #443.
