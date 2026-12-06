# Show a QR code for a share link (#402)

After a link is created, a QR code button next to Copy and Share opens a dialog with the link as a QR code, so it can be scanned at a meeting.

| File                                         | Change                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `frontend/src/ui-local/qr-sharing.tsx`       | Local fallback for `qr-sharing`: `QrImage` (SVG drawn from the code's modules) and `QrSharingButton` (dialog) |
| `frontend/src/share.tsx`                     | Adds the button beside Copy and Share                                                                         |
| `frontend/package.json`, `package-lock.json` | Adds `qrcode-generator@2.0.4` (exact)                                                                         |

## Package (user decision 2026-12-06)

`qrcode-generator@2.0.4`: MIT, published 2025-08-07, 0 dependencies. Installed with `--ignore-scripts --save-exact --workspace frontend`. The SVG is built as React elements, not injected HTML.

## Tests

- `ui-local/qr-sharing.test.tsx`: SVG output (quiet zone, differs per link), dialog opens and closes with Escape. `share.test.tsx` opens the dialog from a created link.

## Browser check (2026-12-06)

- 1440×900 and 390×844: the dialog shows a white-backed code with a quiet zone, and fits the screen on the phone.
