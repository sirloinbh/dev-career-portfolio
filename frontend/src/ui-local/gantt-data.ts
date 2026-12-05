// Local fallback for the gantt-chart pattern. Replace with the design-system version when sirloinbh/design-system#122 ships.

// Placement of bars on a year axis; gantt-chart.tsx draws them. Dates are YYYY-MM-DD.

export type GanttRow = {
  key: string;
  label: string;
  /** YYYY-MM-DD. */
  start: string;
  /** YYYY-MM-DD; for an ongoing row, the date it is drawn up to. */
  end: string;
  ongoing: boolean;
  /** Where the bar links to. */
  to: string;
  /** The text on the bar and its accessible name, for example "Mar 2020 – Present". */
  periodText: string;
  tone: 'primary' | 'success' | 'muted';
};

const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** The first and last year the rows touch; the axis runs from 1 January of the first to 31 December of the last. */
export function yearSpan(rows: readonly GanttRow[]) {
  if (rows.length === 0) return undefined;
  const first = Math.min(...rows.map((r) => Number(r.start.slice(0, 4))));
  const last = Math.max(...rows.map((r) => Number(r.end.slice(0, 4))));
  return { first, last: Math.max(first, last) };
}

/** Left offset and width of a row as percentages of the axis; a bar is never thinner than 0.5% so a one-day entry shows. */
export function barPlace(
  row: Pick<GanttRow, 'start' | 'end'>,
  span: { first: number; last: number },
) {
  const from = day(`${String(span.first)}-01-01`);
  const total = day(`${String(span.last + 1)}-01-01`) - from;
  const left = ((day(row.start) - from) / total) * 100;
  const width = Math.max(0.5, ((day(row.end) + 1 - day(row.start)) / total) * 100);
  return { left, width: Math.min(width, 100 - left) };
}
