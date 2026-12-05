// Local fallback for the share-sheet pattern. Replace with the design-system version when sirloinbh/design-system#119 ships.
import { Share2 } from 'lucide-react';

import { Button } from '../components/ui/button';

/** True when the browser can open the system share sheet (phones and some desktops). */
const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * Opens the system share sheet for `url`. It renders nothing where the Web Share API is missing, so the Copy button
 * next to it stays the fallback. Closing the sheet without choosing is not an error.
 */
export function ShareSheetButton({ url, title }: { url: string; title: string }) {
  if (!canShare()) return null;
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        navigator.share({ title, url }).catch((error: unknown) => {
          if (!(error instanceof DOMException && error.name === 'AbortError')) {
            console.warn('The share sheet failed', error);
          }
        });
      }}
    >
      <Share2 aria-hidden />
      Share
    </Button>
  );
}
