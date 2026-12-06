// Local fallback for the bottom-tab-bar pattern. Replace with the design-system version when sirloinbh/design-system#117 ships.
import type { LucideIcon } from 'lucide-react';

import { cn } from '../lib/utils';

export type TabItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** More paths the tab stands for; `/a` matches `/a` and `/a/b`, not `/ab`. */
  activePaths?: string[] | undefined;
};

const isUnder = (pathname: string, path: string) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);

/** True when `pathname` is on the item's own path or on one of its `activePaths`. */
export function isTabActive(pathname: string, item: Pick<TabItem, 'to' | 'activePaths'>) {
  return [item.to, ...(item.activePaths ?? [])].some((path) => isUnder(pathname, path));
}

export const tabClass = (active: boolean) =>
  cn(
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-caption whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
    active ? 'font-medium text-primary' : 'text-muted-foreground',
  );
