# #365 Timeline on a real time axis

- The Timeline page now draws every career, education and project (projects nested under a career get their own row) as a bar on a year axis, so overlapping entries show as overlapping bars. Each bar is a link to its edit page and carries the period as text; an ongoing entry ends in an arrow and a dashed edge.
- A "Zoom the time axis" range slider sets the pixels per year (48 to 240); the chart scrolls sideways when wider than the page.
- The drawing shows from the `md` width up and is hidden from screen readers with its links out of the tab order: the card list stays the accessible view and the phone view.
- The card list is now grouped under sticky year headings (`h2`; entry titles moved to `h3`). A run of overlapping entries sits under the year its newest entry began.

## Local fallbacks (`frontend/src/ui-local/`)

User decision 2026-12-05: build now with local fallbacks.

- `gantt-chart.tsx` + `gantt-data.ts` (sirloinbh/design-system#122), `range-slider.tsx` (#121), `grouped-list.tsx` (#121).
- The `timeline` pattern for this page is the page itself; the vertical status-history `timeline` fallback comes with #364.

No API or data change.
