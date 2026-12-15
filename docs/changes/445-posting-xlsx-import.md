# Import the job posting workbook (#445)

The shortlist workbook (`.xlsx`) is read directly. Every posting sheet becomes `considering` applications (#440); a posting that is already saved, or that is in two sheets, counts once as a duplicate. The screen is on its own route `/job-posting-import` for now; the Job postings list (#441) will link to it.

## Decision: a new package (user, 2026-12-16)

`read-excel-file@9.3.28` in `backend` only, pinned exactly, installed with `--ignore-scripts` after the user reconfirmed. MIT, read-only, no install scripts, 4 dependencies (saxen, fflate, worker-f, unzipper-esm). Chosen over `exceljs@4.4.0` (21.8 MB, 9 dependencies, also writes files, which is not needed). The lockfile is committed.

## How it reads

| Sheet                                 | Meaning                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `관심·유사 기업`                      | Watch list (`watch` is `interest` or `similar` from the `구분` column), company size unknown |
| `대기업`, `중견기업`, `중소·스타트업` | `company_size` large, mid_sized, small                                                       |
| `확인 메모`, `드롭다운 옵션`          | Skipped; any other sheet name is skipped and said so                                         |

- The header row is found by name (a company and a posting link) in the first 10 rows, so each sheet's own headers work. Mapped: 회사, 회사 (그룹), 포지션, 마감, 전형 (시험), 요구 경력 / 경력 조건, 업무·기술 variants, 공고에 나온 기술, 걸리는 점·메모 / 메모, 근무지, 연봉…, 원티드 연봉 태그, 기업 구분, 적합도, 구분, 공고 링크.
- `마감`: a date cell or `YYYY-MM-DD [HH:MM]` text is a date and time; `상시…` is rolling; `공고 확인` is check posting; anything else (for example a date with no year) becomes check posting with a warning.
- Experience, salary (man-won) and tech tags are parsed as the issue says; the source comes from the link host.
- A posting in two sheets is kept once, in the first sheet, and takes what that row lacks from the other sheet's row (the watch list has few columns).
- Rows are validated with the same `applicationInput` schema as the application form. A save (`?commit=true`) writes the valid rows in one transaction, each with its first status-history row; rows with errors are reported and left out. Without `commit` the route only reports.

| File                                                                 | Change                                                                  |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `backend/package.json`, `package-lock.json`                          | `read-excel-file` 9.3.28                                                |
| `backend/src/routes/job-posting-import-parse.ts`                     | Sheet and cell parsing, no database                                     |
| `backend/src/routes/job-posting-import.ts`, `app.ts`, `openapi.ts`   | `POST /api/job-posting-import` (multipart, 5 MB, `.xlsx` only)          |
| `frontend/src/job-posting-import*.ts(x)`, `pages.tsx`, `app.tsx`     | Import screen: choose file, check, per-sheet report, import             |
| `backend/test/job-posting-import*.test.ts`, `backend/test/fixtures/` | Parser, preview and duplicate tests; DB test; a made-up sample workbook |

The sample workbook `backend/test/fixtures/postings-sample.xlsx` holds made-up rows only; the user's real spreadsheet is not in the repository. DB integration tests skip locally (no PostgreSQL) and run in CI.
