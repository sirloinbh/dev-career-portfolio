# Closing-soon postings (#443, epic #439)

User decision 2026-12-16: compare the exact deadline time. A deadline at 12/31 00:00 closes at the end of 12/30, so it is closing soon and open through 12/30.

## Rule (frontend `posting-data.ts`, backend `routes/dashboard.ts`)

- A posting is a `considering` application with a dated deadline (`deadline_kind = date`). Rolling, check-posting and no-deadline postings are never marked or listed.
- The **closing day** is the deadline day, or the day before when the time is exactly `00:00`.
- **Closed**: the closing day is before today, or the closing day is today and a time is given that has been reached (`time <= now` in Asia/Seoul). A deadline without a time is open for its whole day.
- **Closing soon**: not closed, and the closing day is from today to the day after tomorrow (the spreadsheet's red rows).

## Changes

- Postings list: closing-soon rows are tinted and carry a "Closing soon" badge; closed rows are dimmed with a "Closed" badge and go to the end under the default sort (dated soonest first, rolling, check posting, no deadline, closed).
- Dashboard: `GET /api/dashboard` answers `closingPostings` (and `windows.postingDays`, 2) and the screen has a "Postings closing soon" block linking to Postings. The time of day is an injectable clock (`createApp` option `time`) so tests pin it.

## Verification

Frontend tests pin the clock (2026-12-16 10:00 Seoul) and cover today, the day after tomorrow, three days out, yesterday, today before and after the time, 00:00 deadlines and rolling. A DB integration test covers the same boundaries in SQL. Browser check at 390x844 and 1440x900: no horizontal page scroll on Postings or the Dashboard.
