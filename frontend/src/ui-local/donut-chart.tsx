// Local fallback for the donut-chart pattern. Replace with the design-system version when sirloinbh/design-system#122 ships.
import { useId } from 'react';

import { ChartTable } from '../components/chart/chart';
import { cn } from '../lib/utils';

export type DonutSlice = { label: string; value: number; tone: DonutTone };
export type DonutTone = 'primary' | 'success' | 'warning' | 'destructive' | 'muted';

const stroke: Record<DonutTone, string> = {
  primary: 'stroke-primary',
  success: 'stroke-success',
  warning: 'stroke-warning',
  destructive: 'stroke-destructive',
  muted: 'stroke-muted-foreground',
};
const swatch: Record<DonutTone, string> = {
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
  muted: 'bg-muted-foreground',
};

const radius = 40;
const circumference = 2 * Math.PI * radius;

/** The share of each slice of the total, in whole slices that have a value; slices of 0 are left out of the ring. */
function donutArcs(slices: readonly DonutSlice[]) {
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  let offset = 0;
  return slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const length = (s.value / total) * circumference;
      const arc = { slice: s, length, offset };
      offset += length;
      return arc;
    });
}

/** A ring split by value, with the same numbers as a visible table under it. `total` is shown in the middle. */
export function DonutChart({
  title,
  valueLabel,
  slices,
  className,
}: {
  title: string;
  valueLabel: string;
  slices: DonutSlice[];
  className?: string;
}) {
  const captionId = useId();
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  return (
    <figure
      data-slot="donut-chart"
      aria-labelledby={captionId}
      className={cn('flex flex-col gap-2', className)}
    >
      <figcaption id={captionId} className="text-body-sm font-medium">
        {title}
      </figcaption>
      {total === 0 ? (
        <p className="text-body-sm text-muted-foreground">No data to show.</p>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div aria-hidden="true" className="relative size-32 shrink-0">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90">
              {donutArcs(slices).map(({ slice, length, offset }) => (
                <circle
                  key={slice.label}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  strokeWidth="16"
                  className={stroke[slice.tone]}
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                />
              ))}
            </svg>
            <span className={cn('text-stat', 'absolute inset-0 flex items-center justify-center')}>
              {total}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <ul aria-hidden="true" className="flex flex-wrap gap-x-3 gap-y-1 text-meta">
              {slices
                .filter((s) => s.value > 0)
                .map((s) => (
                  <li key={s.label} className="flex items-center gap-1">
                    <span className={cn('size-2.5 rounded-full', swatch[s.tone])} />
                    {s.label}
                  </li>
                ))}
            </ul>
            <ChartTable
              caption={title}
              data={slices.map((s) => ({ label: s.label, value: s.value }))}
              valueLabel={valueLabel}
              className="[&_caption]:sr-only"
            />
          </div>
        </div>
      )}
    </figure>
  );
}
