// Local fallback for the scroll-shadows pattern. Replace with the design-system version when sirloinbh/design-system#117 ships.
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { cn } from '../lib/utils';

/**
 * Fades the edges of a sideways-scrolling row while more of it lies beyond that edge. The row to watch is the
 * first element inside, which is the one that has `overflow-x: auto`.
 */
export function ScrollShadows({ children }: { children: ReactNode }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const scroller = wrapper.current?.firstElementChild;
    if (!(scroller instanceof HTMLElement)) return;
    const update = () =>
      setEdges({
        start: scroller.scrollLeft > 1,
        end: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1,
      });
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      scroller.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const shadow = 'pointer-events-none absolute inset-y-0 w-6 from-background to-transparent';
  return (
    <div ref={wrapper} className="relative" data-slot="scroll-shadows">
      {children}
      <span
        aria-hidden
        data-edge="start"
        className={cn(shadow, 'left-0 bg-gradient-to-r', edges.start ? 'opacity-100' : 'opacity-0')}
      />
      <span
        aria-hidden
        data-edge="end"
        className={cn(shadow, 'right-0 bg-gradient-to-l', edges.end ? 'opacity-100' : 'opacity-0')}
      />
    </div>
  );
}
