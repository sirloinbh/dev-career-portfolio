# #366 Dashboard KPI cards, status donut and skill charts

The Dashboard now shows how the profile and the job search are doing, not only item counts.

- Three KPI cards, each linking to the list it summarizes: active applications (everything except Rejected and Withdrawn), drafts due in the next 7 days, and total work experience (from the server total in `GET /api/careers`).
- Applications by status as a donut with a visible table of every status (including empty ones).
- Skills by category as two bar charts (average proficiency, average months used, from the managed `components/chart`) and a "Top skills" radar option; both have a table alternative.
- The cards sit in a dashboard grid that is one column on a phone. The section counts stay as links below.
- Numbers are worked out in `dashboard-data.ts` (`activeApplications`, `deadlinesWithin`, `statusSlices`, `skillCategoryStats`, `topSkills`) and tested there.

## Local fallbacks (`frontend/src/ui-local/`)

User decision 2026-12-05: build now with local fallbacks. Each file starts with a "Replace with the design-system version" line.

- `kpi-card` (sirloinbh/design-system#122), `donut-chart` (#122), `radar-chart` (#122), `dashboard-layout` (#117).
- `bar-chart` is not a fallback: the managed `components/chart` `BarChart` is used.

## Not included

No QR/packages; no backend change. The charts read the existing `/api/applications`, `/api/skills` and `/api/careers` lists.
