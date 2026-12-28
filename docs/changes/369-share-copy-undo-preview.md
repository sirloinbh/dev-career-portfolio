# Make sharing a link one tap: copy, share sheet, undo, preview (#369)

The Share page now copies the new link with a visible Copied state and a toast, opens the phone's share sheet where the browser has one, lets the owner undo "Turn off" for 6 seconds, and shows a preview of the picked items beside the picker on desktop (lg and up).

| File                                    | Change                                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `frontend/src/share.tsx`                | Uses the four fallbacks below; adds the preview pane and the "Turning off… Undo" row state          |
| `frontend/src/ui-local/copy-link.tsx`   | Copy button, "Copied" state for 2 s, toast                                                          |
| `frontend/src/ui-local/share-sheet.tsx` | Share button using `navigator.share`; renders nothing where it is missing (Copy stays the fallback) |
| `frontend/src/ui-local/undo-toast.tsx`  | `useUndoable`: delays an action 6 s with an Undo toast (removed by #519)                            |
| `frontend/src/ui-local/split-view.tsx`  | Two panes from lg, stacked below, second pane sticky                                                |
| `frontend/src/share.test.tsx`           | Turn-off wait, Undo, preview, copy and share tests                                                  |

## Decisions

- User decision 2026-12-05: build now with local fallbacks (design-system#118, #119); leave the QR code out (no package install). The QR code is tracked in #402 under epic #362.
- Undo: the request was sent after the 6 s wait, and a closed tab dropped it. #519 replaced this: the revoke is sent at once and Undo restores the link.
- Preview: the link token is shown only once, so the public page cannot be loaded beside the picker; the preview lists what the picks would show.
- "A turned-off link shows the public page as unavailable" already held (the server answers 404 and the page says "This link does not work"; covered by an existing test).

## Browser check (2026-12-05)

- 1440×900: picker and Preview side by side. 390×844: Preview stacks under the form; Turn off shows the Undo toast and the row's "Turning off… Undo".
