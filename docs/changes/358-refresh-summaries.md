# #358 A save refreshes the Dashboard and search results too (first step)

`useRefreshList(path)` is what every entity write calls after saving. It refreshed only the written list, so the Dashboard counts and the search results, which read every list, could show the old numbers for up to the 30 s fresh time after a save. It now also invalidates `/api/dashboard` and `/api/search…` keys (`list-query.ts`, test in `list-query.test.tsx`).

Still open on #358: moving the create/update/delete callbacks onto `useApiMutation` (the screens still call the API through their own functions and then `useRefreshList`). That is done area by area in later PRs.
