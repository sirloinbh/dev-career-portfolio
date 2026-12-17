# Sync central standards up to project-standards@d2977a4 (PR #438)

Why now: the total JavaScript bundle budget goes from 299 to 310 KiB (project-standards#1686, user decision 2026-12-18), which PR #481 (#461) and PR #485 (#466) need. The sync stopped after wave 1 because workout-memo's sync PR failed `npm ci`, so it was run with `all_waves` (user decision 2026-12-18) to reach this repo.

## Commits added to the sync PR

| Change                                                      | Why                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package-lock.json`: `@sirloinbh/auth-client` 1.1.1 → 1.2.0 | The sync raised the version in `backend/package.json` and `frontend/package.json` but cannot update the lockfile, so `npm ci` failed. Only this package changed (`npm install --package-lock-only --ignore-scripts`; the user approved the update on 2026-12-18) |
| `backend/test/sign-in.test.ts`                              | auth-client 1.2.0 fills the fields the auth service leaves out with least-privileged defaults (`role: user`, `plan: free`, `timeZone: Asia/Seoul`, `locale: ko`, `consentVersion: null`); the `/api/me` test expects them now                                    |
| `frontend/src/app.test.tsx`                                 | The synced `sign-in.tsx` shows an account menu (project-standards#1597) instead of the name text and a sign-out link; the test checks the menu button for the user's name. The menu's own items are covered by the managed `account-menu.test.tsx`               |

## Verification (Windows, no Docker)

- `npm ci --ignore-scripts`: pass. Prettier and ESLint on the changed files: pass. `npm run build`: pass. `npm run test:skills`: pass.
- Backend tests: 2 fail in `server-start.test.ts` (SIGINT exit code on Windows, also on unchanged main); the sign-in test passes after the change; DB integration tests skipped without `TEST_DATABASE_URL`.
- Frontend tests: 1 fails in `list-toolbar.test.tsx` (Windows collation, also on unchanged main); `app.test.tsx` 16 pass.
- CI on Linux is the check for the skipped and Windows-only cases.

## Follow-up

- The new sign-in states `consent-required` and `owner-only` reach the public Home entry (`frontend/src/visitor.ts`, `app.tsx`): at `/` any state other than signed in shows the public page, which is the intended behaviour.
