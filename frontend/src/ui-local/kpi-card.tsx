// Local fallback for the kpi-card pattern. Replace with the design-system version when sirloinbh/design-system#122 ships.
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '../lib/utils';

/** One key number that links to the list it summarizes: a label, the value with its unit, and a short note. */
export function KpiCard({
  label,
  value,
  unit,
  note,
  to,
  icon,
  className,
}: {
  label: string;
  value: string;
  unit?: string;
  note: string;
  to: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <Link
      to={to}
      data-slot="kpi-card"
      className={cn(
        'flex h-full flex-col gap-2 rounded-xl border bg-card p-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
        className,
      )}
    >
      <span className="flex items-center justify-between gap-2 text-caption text-muted-foreground">
        {label}
        {icon ? (
          <span className="flex rounded-md bg-muted p-1.5 text-foreground">{icon}</span>
        ) : null}
      </span>
      <span className="text-stat break-words">
        {value}
        {unit ? (
          <small className="ml-1.5 text-caption tracking-normal text-muted-foreground">
            {unit}
          </small>
        ) : null}
      </span>
      <span className="text-meta text-muted-foreground">{note}</span>
    </Link>
  );
}
