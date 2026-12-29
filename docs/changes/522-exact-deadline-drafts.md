# #522 Apply the exact-deadline rule to drafting applications

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/522>

## Purpose

The rule of #443 (a 12/31 00:00 deadline closes at the end of 12/30, and a time that has been reached is closed) was lost when a posting moved to Drafting. A closed draft showed "Due today" on 12/31.

## Changes

- `frontend/src/deadline.ts` holds the one rule, moved out of `posting-data.ts`. Postings, Today, Cover letters and the dashboard numbers use it.
- `backend/src/deadline.ts` holds the same rule in SQL. The dashboard's two deadline lists and `today_summary` use it.
- Draft deadlines show their time. Rolling and check-posting drafts say so instead of "No deadline".
- `GET /api/dashboard`: `upcomingDeadlines` rows have `deadlineTime`.

## Decisions

- `today_summary` leaves out a deadline whose time has passed only when it is asked about the current day. For another day it counts every deadline that closes on that day.

## Verification

- Frontend tests cover a 00:00 deadline, a time already reached and a rolling draft in Cover letters, Today and the dashboard numbers.
- The dashboard integration test covers the same cases in SQL for drafts and `today_summary`. It needs a database, so it runs in CI only.
