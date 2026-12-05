// Local fallback for the split-view pattern. Replace with the design-system version when sirloinbh/design-system#119 ships.
import type { ReactNode } from 'react';

/** Two panes side by side from lg (1024px), stacked below it. The second pane stays in view while the first scrolls. */
export function SplitView({
  primary,
  secondary,
  secondaryLabel,
}: {
  primary: ReactNode;
  secondary: ReactNode;
  secondaryLabel: string;
}) {
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="min-w-0">{primary}</div>
      <aside
        aria-label={secondaryLabel}
        className="rounded-xl border p-4 lg:sticky lg:top-[calc(3.5rem+env(safe-area-inset-top)+1.5rem)]"
      >
        {secondary}
      </aside>
    </div>
  );
}
