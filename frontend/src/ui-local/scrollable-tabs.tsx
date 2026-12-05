// Local fallback for the scrollable-tabs pattern. Replace with the design-system version when sirloinbh/design-system#117 ships.
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { type NavTabItem, NavTabs } from '../components/nav-tabs/nav-tabs';
import { ScrollShadows } from './scroll-shadows';

/** Page tabs that scroll sideways, fade at the edges, and bring the current tab into view on load and on change. */
export function ScrollableTabs({ label, items }: { label: string; items: NavTabItem[] }) {
  const root = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const scroller = root.current?.querySelector<HTMLElement>('[data-slot="nav-tabs"]');
    const current = scroller?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!scroller || !current) return;
    // Scroll the row only (scrollIntoView would also move the page).
    scroller.scrollLeft = current.offsetLeft - (scroller.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  return (
    <div ref={root}>
      <ScrollShadows>
        <NavTabs label={label} items={items} />
      </ScrollShadows>
    </div>
  );
}
