// Local fallback for the sticky-action-bar pattern. Replace with the design-system version when sirloinbh/design-system#120 ships.
import type { ReactNode } from 'react';

import { cn } from '../lib/utils';

/**
 * The Save and Cancel buttons of a long form. The bar sticks to the bottom of the screen while the form is longer than
 * the screen, so Save is always in reach; at the end of the form it sits in place. It keeps clear of the phone's home
 * indicator.
 */
export function StickyActionBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="sticky-action-bar"
      className={cn(
        'sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap gap-2 border-t bg-background py-3 md:bottom-0',
        className,
      )}
    >
      {children}
    </div>
  );
}
