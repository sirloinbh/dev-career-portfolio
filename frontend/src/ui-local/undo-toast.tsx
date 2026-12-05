// Local fallback for the undo pattern. Replace with the design-system version when sirloinbh/design-system#119 ships.
import { useCallback, useEffect, useRef, useState } from 'react';

import { toast } from '../components/ui/sonner';

export const UNDO_MS = 6000;

type Pending = { timer: number; commit: () => void; toastId: string | number };

/**
 * Runs an action after a short wait, so the person can undo it first. The action is not sent until the wait ends,
 * and leaving the page ends the wait early (the action then runs), so nothing the person chose is lost.
 * `pending` lists the keys that are waiting, for the screen to show them.
 */
export function useUndoable() {
  const waiting = useRef(new Map<number, Pending>());
  const [pending, setPending] = useState<number[]>([]);
  const sync = () => setPending([...waiting.current.keys()]);

  const undo = useCallback((key: number) => {
    const item = waiting.current.get(key);
    if (!item) return;
    window.clearTimeout(item.timer);
    toast.dismiss(item.toastId);
    waiting.current.delete(key);
    setPending([...waiting.current.keys()]);
  }, []);

  const run = useCallback(
    (key: number, commit: () => void, message: string) => {
      if (waiting.current.has(key)) return;
      const timer = window.setTimeout(() => {
        waiting.current.delete(key);
        setPending([...waiting.current.keys()]);
        commit();
      }, UNDO_MS);
      const toastId = toast(message, {
        duration: UNDO_MS,
        action: { label: 'Undo', onClick: () => undo(key) },
      });
      waiting.current.set(key, { timer, commit, toastId });
      sync();
    },
    [undo],
  );

  useEffect(() => {
    const items = waiting.current;
    return () => {
      for (const item of items.values()) {
        window.clearTimeout(item.timer);
        item.commit();
      }
      items.clear();
    };
  }, []);

  return { pending, run, undo };
}
