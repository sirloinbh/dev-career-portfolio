# Postings view and posting fields on the form (#441, epic #439)

Per the 2026-12-16 decision, a posting is an `applications` row in the `considering` stage (#440), so this screen is a view of those rows.

## What changed

- **Postings menu** (`/postings`, `/postings/new`, `/postings/:id/edit`; menu item after Timeline, in More on a phone). The list shows only `considering` applications from the shared `/api/applications` cache entry.
- **Sheet tabs** (All, Watch, Large, Mid-sized, Small and startup) with counts, kept in the URL (`?tab=`). A watched company is only on Watch; an unknown size sits with small. Search and sort sit above, default sort is dated deadline soonest first (then time), then Rolling, then Check posting, then no deadline.
- **Wide screens** show a table with sticky Company and Position columns; **phones** show cards. Each row shows fit, deadline (or `Rolling` / `Check posting`, with the time when there is one), experience, technology tags, location, salary and a link to the posting.
- **The application form** has a Deadline kind pick list (the date and time inputs show only for `Date`), and a Posting details section: company group and kind, size, watch, fit, source, test, selection process, experience, location, years, salary text/tag/min/max, duties, technology tags. New and Edit postings reuse the application form; a new posting starts as Considering.
- A status move (Move to, board drag) sends only the base fields, so it cannot overwrite posting fields (the server keeps fields a body leaves out, #440).
- Number fields that are not whole numbers are sent as text so the server's message shows under the field.

## Not in this PR

Search notes keep their own route (`/search-notes`); the deadline highlight and dashboard are #443 and #444.

## Verification

Screen tests in `frontend/src/postings.test.tsx` (tabs, order, card, table, add, edit, delete, helpers); form and app tests updated for the new fields and menu item. Browser check at 390x844 and 1440x900 with the API mocked in Chrome: no horizontal page scroll on the list, the new form or the edit form (the table scrolls inside its own region on narrow widths).
