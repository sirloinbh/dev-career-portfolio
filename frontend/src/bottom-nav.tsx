import { Ellipsis } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';

import { ICON_SIZE } from './lib/icons';
import { BottomSheet } from './ui-local/bottom-sheet';
import { BottomTabBar } from './ui-local/bottom-tab-bar';
import { BOTTOM_BAR_SPACE } from './ui-local/safe-area';
import { isTabActive, tabClass, type TabItem } from './ui-local/tab-state';

// The phone navigation (#363): four tabs for the pages used most, and a More sheet for the rest, so every page is
// at most two taps away. From md (768px) the shell's own sidebar takes over and this bar is hidden.

export function BottomNav({ tabs, more }: { tabs: TabItem[]; more: TabItem[] }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const moreActive = more.some((item) => isTabActive(pathname, item));
  return (
    <>
      {/* Leaves room under the page so the fixed bar never covers its last lines. */}
      <div aria-hidden className={`${BOTTOM_BAR_SPACE} md:hidden`} />
      <BottomTabBar label="Quick menu" items={tabs} className="md:hidden">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-current={moreActive ? 'true' : undefined}
          onClick={() => setOpen(true)}
          className={`${tabClass(moreActive)} w-full cursor-pointer`}
        >
          <Ellipsis className={ICON_SIZE.menu} aria-hidden />
          More
        </button>
      </BottomTabBar>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title="More"
        description="The other pages of the app"
      >
        <nav aria-label="More pages">
          <ul className="flex flex-col gap-1 p-2">
            {more.map((item) => {
              const active = isTabActive(pathname, item);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={() => setOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-md px-3 text-body-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 ${active ? 'bg-accent font-medium' : ''}`}
                  >
                    <item.icon className={`${ICON_SIZE.menu} shrink-0`} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </BottomSheet>
    </>
  );
}
