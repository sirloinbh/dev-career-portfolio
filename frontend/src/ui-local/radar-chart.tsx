// Local fallback for the radar-chart pattern. Replace with the design-system version when sirloinbh/design-system#122 ships.
import { useId } from 'react';

import { ChartTable } from '../components/chart/chart';
import { cn } from '../lib/utils';

const size = 100;
const center = size / 2;
const radius = 34;

/** The point of axis `i` of `count` at `fraction` (0 to 1) of the radius; axis 0 points up. */
function radarPoint(i: number, count: number, fraction: number) {
  const angle = (2 * Math.PI * i) / count - Math.PI / 2;
  return [
    center + Math.cos(angle) * radius * fraction,
    center + Math.sin(angle) * radius * fraction,
  ] as const;
}

/** A web with one axis per value (3 or more) and a filled shape; the values are also in a table. */
export function RadarChart({
  title,
  valueLabel,
  max,
  data,
  className,
}: {
  title: string;
  valueLabel: string;
  max: number;
  data: { label: string; value: number }[];
  className?: string;
}) {
  const captionId = useId();
  const count = data.length;
  const shape = data
    .map((d, i) => radarPoint(i, count, Math.min(1, Math.max(0, d.value / max))).join(','))
    .join(' ');
  return (
    <figure
      data-slot="radar-chart"
      aria-labelledby={captionId}
      className={cn('flex flex-col gap-2', className)}
    >
      <figcaption id={captionId} className="text-body-sm font-medium">
        {title}
      </figcaption>
      {count < 3 ? (
        <p className="text-body-sm text-muted-foreground">
          Add at least 3 skills to draw this chart.
        </p>
      ) : (
        <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-72">
          <svg viewBox={`0 0 ${size} ${size}`} className="size-full">
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <polygon
                key={f}
                points={data.map((_, i) => radarPoint(i, count, f).join(',')).join(' ')}
                className="fill-none stroke-border"
                strokeWidth="0.4"
              />
            ))}
            {data.map((d, i) => (
              <line
                key={d.label}
                x1={center}
                y1={center}
                x2={radarPoint(i, count, 1)[0]}
                y2={radarPoint(i, count, 1)[1]}
                className="stroke-border"
                strokeWidth="0.4"
              />
            ))}
            <polygon points={shape} className="fill-primary/20 stroke-primary" strokeWidth="0.8" />
          </svg>
          {data.map((d, i) => {
            const [x, y] = radarPoint(i, count, 1.28);
            return (
              <span
                key={d.label}
                className="absolute max-w-20 -translate-x-1/2 -translate-y-1/2 truncate text-meta text-muted-foreground"
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                {d.label}
              </span>
            );
          })}
        </div>
      )}
      {count > 0 ? (
        <ChartTable caption={title} data={data} valueLabel={valueLabel} className="sr-only" />
      ) : null}
    </figure>
  );
}
