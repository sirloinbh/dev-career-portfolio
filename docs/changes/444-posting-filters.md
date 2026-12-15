# Posting search and filters (#444, epic #439)

Postings are `considering` applications (2026-12-16 decision), so the filters work on the rows the Postings screen already loaded.

## What changed

- **Text search** (company, group, position, duties, memo, location, technology) is the existing list search above the sheet tabs.
- **Filters** in `posting-filters.ts` and `posting-filter-bar.tsx`: fit, watch, company size, source, test status, technology tag (any case), region (Seoul or Gyeonggi, read from the `location` text in Korean or English, city names included), experience (the posting accepts N years; a posting with no years is kept), salary (the top end reaches N in 10,000 KRW; a posting with no figure is kept) and Hide closed (uses the #443 closing rule).
- Filters are URL query parameters (`fit`, `watch`, `size`, `source`, `test`, `tech`, `region`, `years`, `salary`, `hideClosed=1`) next to `q`, `sort` and `tab`, so a filtered view can be reopened. The sheet tab counts follow the filters.
- **Top-bar search** (`GET /api/search`): the application branch also looks in company group, duties, location and technologies, and a `considering` application opens `/postings/:id/edit` with the snippet `Posting · ...` instead of the application page.

## Not done

The issue's "status (hide skipped by default)" filter has no meaning now: the `skipped` status belonged to the dropped `job_postings` table and applications have no such stage. A posting that is not wanted can be moved to Withdrawn, which leaves the Postings list.

## Verification

Unit and screen tests in `frontend/src/postings.test.tsx` cover each filter, a combination, the URL round trip and the on-screen behaviour; `backend/test/search.integration.test.ts` covers the posting search and path (CI only, no local database). Browser check at 390x844 and 1440x900 with the API mocked: no horizontal page scroll with filters in the URL.
