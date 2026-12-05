// Local helper for the kanban-board pattern (a board on wide screens, a list on phones).
import { useEffect, useState } from 'react';

/** True while the media query matches. False where the browser has no `matchMedia` (a test, a very old browser). */
export function useMediaQuery(query: string) {
  const read = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}
