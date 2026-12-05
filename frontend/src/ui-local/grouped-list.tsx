// Local fallback for the grouped-list pattern. Replace with the design-system version when sirloinbh/design-system#121 ships.
import type { ReactNode } from 'react';

import { cn } from '../lib/utils';

/** Sections under headings that stick to the top while their section scrolls by. `top` is the sticky offset class. */
export function GroupedList({
  groups,
  headingLevel: Heading = 'h2',
  stickyTop = 'top-0',
  className,
}: {
  groups: { key: string; heading: string; children: ReactNode }[];
  headingLevel?: 'h2' | 'h3';
  stickyTop?: string;
  className?: string;
}) {
  return (
    <div data-slot="grouped-list" className={cn('flex flex-col gap-4', className)}>
      {groups.map((group) => (
        <section key={group.key} aria-label={group.heading} className="flex flex-col gap-3">
          <Heading
            className={cn(
              'sticky z-10 bg-background/95 py-1 text-body-sm font-semibold text-muted-foreground backdrop-blur',
              stickyTop,
            )}
          >
            {group.heading}
          </Heading>
          {group.children}
        </section>
      ))}
    </div>
  );
}
