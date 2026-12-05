// Local fallback for the gantt-chart pattern. Replace with the design-system version when sirloinbh/design-system#122 ships.
import { Link } from 'react-router';

import { cn } from '../lib/utils';
import { barPlace, type GanttRow, yearSpan } from './gantt-data';

const toneClass = {
  primary: 'bg-primary text-primary-foreground',
  success: 'bg-success text-success-foreground',
  muted: 'bg-muted-foreground text-background',
} as const;

/**
 * One bar per row on a year axis. The bars link to where the row is edited and carry the period as text; an ongoing
 * bar ends in an arrow. The drawing is a second view of the same rows, so it is hidden from screen readers and its
 * links are out of the tab order (the list view is the accessible one). `pxPerYear` zooms the axis.
 */
export function GanttChart({
  rows,
  pxPerYear,
  className,
}: {
  rows: readonly GanttRow[];
  pxPerYear: number;
  className?: string;
}) {
  const span = yearSpan(rows);
  if (!span) return null;
  const years = Array.from({ length: span.last - span.first + 1 }, (_, i) => span.first + i);
  return (
    <div
      data-slot="gantt-chart"
      aria-hidden="true"
      className={cn('overflow-x-auto rounded-xl border bg-card', className)}
    >
      <div style={{ width: `${String(years.length * pxPerYear)}px`, minWidth: '100%' }}>
        <div className="flex border-b text-meta text-muted-foreground">
          {years.map((year) => (
            <span key={year} className="flex-1 border-l px-1 first:border-l-0">
              {year}
            </span>
          ))}
        </div>
        <ul className="flex flex-col gap-1 py-2">
          {rows.map((row) => {
            const { left, width } = barPlace(row, span);
            return (
              <li key={row.key} className="relative h-7">
                <Link
                  to={row.to}
                  tabIndex={-1}
                  title={`${row.label} · ${row.periodText}`}
                  className={cn(
                    'absolute flex h-7 min-w-0 items-center gap-1 overflow-hidden rounded-md px-2 text-meta whitespace-nowrap',
                    toneClass[row.tone],
                    row.ongoing && 'rounded-r-none border-r-4 border-dashed border-foreground/60',
                  )}
                  style={{ left: `${String(left)}%`, width: `${String(width)}%` }}
                >
                  <span className="truncate">
                    {row.label} · {row.periodText}
                  </span>
                  {row.ongoing ? <span aria-hidden>→</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
