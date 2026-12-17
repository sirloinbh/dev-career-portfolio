# Keep 00:00 deadlines when importing the posting workbook (#477)

User decision 2026-12-16 (#443): a deadline at 12/31 00:00 closes at the end of 12/30. The form stores it as `deadline` 2026-12-31 and `deadline_time` 00:00, and the dashboard rule (lane-1's SQL, unchanged) reads that pair.

What the import does, now pinned by tests:

- A deadline written as text keeps its time, midnight included: `2026-12-31 00:00`, `2026-12-31 0:00` and `2026.12.31 (목) 00:00` all become 2026-12-31 and 00:00. A time that is not a clock time (`24:00`) is left out and the day stays.
- A real date cell keeps its time of day (`18:00`, `00:01`). A cell at exactly midnight cannot be told from a date-only cell, because the workbook stores both as the same number and the reader does not expose the cell format, so it stays "no time" (open all day). To mark a midnight deadline, write it as text in the workbook.

| File                                                  | Change                                                                                                                                                         |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routes/job-posting-import-parse.ts`      | A comment on the date cell rule; no behavior change                                                                                                            |
| `backend/test/job-posting-import.test.ts`             | Parser tests for the text and date cell cases above                                                                                                            |
| `backend/test/job-posting-import.integration.test.ts` | A DB test: a workbook row `2026-12-31 00:00` is stored as that date and time, is on the closing-soon list on 12/30 and is not on it on 12/31 (00:00 and 10:00) |

DB integration tests skip locally (no PostgreSQL) and run in CI.

## Decision (2026-12-16)

The user chose option A on #477: merge as is. In the real workbook only one deadline cell has a date-time format at 00:00 (BGF 12/31 00:00); the other 70 are date-only. The user fixes that one row by hand after the import, so no parser change is needed.
