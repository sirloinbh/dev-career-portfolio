// Local fallback for the dashboard-layout pattern. Replace with the design-system version when sirloinbh/design-system#117 ships.
import type { ReactNode } from 'react';

import { cn } from '../lib/utils';

const columns = {
  /** Summary cards: one column on a phone, then three. */
  kpi: 'grid-cols-1 sm:grid-cols-3',
  /** Charts and lists: one column on a phone, two from the medium width. */
  panels: 'grid-cols-1 md:grid-cols-2',
} as const;

/** A dashboard row: one column on a phone, more as the width grows. */
export function DashboardGrid({
  kind,
  children,
  className,
  label,
}: {
  kind: keyof typeof columns;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      data-slot="dashboard-grid"
      className={cn('grid gap-3', columns[kind], className)}
    >
      {children}
    </div>
  );
}
