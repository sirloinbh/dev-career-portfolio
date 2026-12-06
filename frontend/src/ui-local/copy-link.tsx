// Local fallback for the copy-link pattern. Replace with the design-system version when sirloinbh/design-system#119 ships.
import { Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../components/ui/button';
import { toast } from '../components/ui/sonner';
import { ConfirmIcon } from '../lib/icons';

const COPIED_MS = 2000;

/** Copies `text` to the clipboard, shows a toast, and keeps the button on "Copied" for two seconds. */
export function CopyLinkButton({
  text,
  onResult,
}: {
  text: string;
  /** Called with whether the copy worked, so the screen can show its own notice. */
  onResult?: (copied: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Link copied');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
      onResult?.(true);
    } catch {
      onResult?.(false);
    }
  }

  return (
    <Button type="button" variant="outline" onClick={() => void copy()}>
      {copied ? <ConfirmIcon aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
    </Button>
  );
}
