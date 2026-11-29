# Add the Branding menu page with SNS links (#299)

A "Branding" item (after Share) opens `/branding`, where the owner adds, edits, reorders and deletes SNS and web links. It uses the API from #298.

| File                             | Change                                                                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/branding-data.ts`  | Types, platform names and icons, API calls, and `reorderCalls` (renumbers positions so ties cannot stick)                                                                                                 |
| `frontend/src/branding.tsx`      | The page: add/edit form (platform list, name, link), cards with icon, platform name and a safe `ExternalLink`, move up/down, delete with the confirm dialog, loading, error (with retry) and empty states |
| `frontend/src/app.tsx`           | `/branding` page and the "Branding" menu item after Share                                                                                                                                                 |
| `frontend/src/branding.test.tsx` | Menu position, saved links shown, add with a refused address, edit, delete, reorder, load failure, `reorderCalls`                                                                                         |

- The icon set has no brand logos, so each platform has a plain symbol (briefcase, code, video, feed, @, camera, globe) with the platform name written beside it.
- The form has `noValidate` so the server's English field message is shown instead of the browser's.
- Browser check (mock API, Vite): 390x844 touch has no horizontal scroll and every control is at least 44 px; 1440x900 shows the page and the menu item.
