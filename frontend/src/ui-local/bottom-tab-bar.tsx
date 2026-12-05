// Local fallback for the bottom-tab-bar pattern. Replace with the design-system version when sirloinbh/design-system#117 ships.
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { ICON_SIZE } from '../lib/icons';
import { cn } from '../lib/utils';
import { SAFE_AREA_BOTTOM, SAFE_AREA_X } from './safe-area';
import { isTabActive, tabClass, type TabItem } from './tab-state';

/** A bar fixed to the bottom of a phone screen. `children` is the last slot, for a button such as "More". */
export function BottomTabBar({
  label,
  items,
  children,
  className,
}: {
  label: string;
  items: TabItem[];
  children?: ReactNode;
  className?: string;
}) {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label={label}
      data-slot="bottom-tab-bar"
      className={cn(
        'fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t bg-background/95 backdrop-blur',
        SAFE_AREA_BOTTOM,
        SAFE_AREA_X,
        className,
      )}
    >
      <ul className="flex">
        {items.map((item) => {
          const active = isTabActive(pathname, item);
          return (
            <li key={item.to} className="flex flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={tabClass(active)}
              >
                <item.icon className={ICON_SIZE.menu} aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
        {children ? <li className="flex flex-1">{children}</li> : null}
      </ul>
    </nav>
  );
}
