// Local fallback for the qr-sharing pattern. Replace with the design-system version when sirloinbh/design-system#119 ships.
import { QrCode } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';

import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';

const QUIET_ZONE = 4;

/** The dark squares of the QR code for `text` as one SVG path, in module units (error correction level M). */
function qrPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col))
        path += `M${String(col + QUIET_ZONE)} ${String(row + QUIET_ZONE)}h1v1h-1z`;
    }
  }
  return { size: count + QUIET_ZONE * 2, path };
}

/** The QR code of a link, drawn as SVG (white background with a quiet zone so a phone camera can read it). */
export function QrImage({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => qrPath(text), [text]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      className="size-full"
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** A button that opens a dialog with the QR code of `url`, for showing the link to someone in the room. */
export function QrSharingButton({ url, title }: { url: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <QrCode aria-hidden />
        QR code
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Scan this with a phone camera to open the link.</DialogDescription>
          </DialogHeader>
          <div className="mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-md border">
            <QrImage text={url} label="QR code of the share link" />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
