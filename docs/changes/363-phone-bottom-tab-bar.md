# Add a phone bottom tab bar and scrollable Profile tabs (#363)

On a phone, Today, Profile, Cover letters and Resume are now bottom tabs, and the other six pages sit behind a More sheet, so every page is at most two taps away. The five Profile tabs scroll sideways, fade at the edges, and scroll the current tab into view on load.

| File                            | Change                                                                                                           |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `frontend/src/bottom-nav.tsx`   | New. The bottom bar plus the More sheet; hidden from md (768px)                                                  |
| `frontend/src/app.tsx`          | Builds both lists from `nav` (so `activePaths` marking is kept) and renders `BottomNav` inside the shell         |
| `frontend/src/profile-tabs.tsx` | Uses `ScrollableTabs`                                                                                            |
| `frontend/src/ui-local/*`       | Local fallbacks: `bottom-tab-bar`, `bottom-sheet`, `scrollable-tabs`, `scroll-shadows`, `safe-area` (with tests) |

## Decisions

- User decision 2026-12-05: build now with local fallbacks (design-system#117 navigation, #118 overlays).
- Sidebar and rail: the managed `AppShell` already shows a fixed sidebar from md (768px) and cannot be edited here, so no separate `sidebar-navigation` or `navigation-rail` was added; tablets and desktop keep that sidebar. The `navigation-rail` card item waits for the design-system pattern.
- The bar is named "Quick menu" so it does not clash with the shell's "Main menu".

## Tests

- `ui-local/bottom-tab-bar.test.tsx`, `ui-local/scrollable-tabs.test.tsx`, and two cases in `app.test.tsx` (tabs, More sheet, Profile marked on `/skills`).

## Browser check (2026-12-05)

- 390×844 (mobile, touch): bar shows Today, Profile, Letters, Resume, More (the Cover letters tab is called Letters so it stays on one line); More opens a sheet with the six other pages; on `/skills` the Profile tab is marked and the Profile tab row is scrolled so the current tab shows after a reload.
- 1440×900: shell sidebar unchanged, bottom bar hidden.
