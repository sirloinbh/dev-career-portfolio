# #293 Group education, career, projects, skills and certifications into one menu with tabs

- Issue: [#293](https://github.com/sirloinbh/dev-career-portfolio/issues/293)

## Changes — 2026-11-29

- The main menu has one "Profile" item (second, after Today) instead of five. It is marked on every address under `/profile`.
- New tab bar `ProfileTabs`/`ProfileLayout` (`frontend/src/profile-tabs.tsx`, built on the existing `NavTabs`) above the list, add and edit pages of the five areas. The active tab comes from the address, so a reload and the back button keep it; the row scrolls sideways at phone width (`NavTabs`).
- **Decision (needs the user's OK, see the PR): the five areas moved to `/profile/educations`, `/profile/careers`, `/profile/projects`, `/profile/skills`, `/profile/certifications`** (with `/new` and `/:id/edit`). The managed app shell marks a menu item active by one path prefix, so one Profile item can be active on all five tabs only if they share a prefix. Every old address (`/careers`, `/careers/new`, `/careers/:id/edit`, and the same for the other four) redirects to its new address and keeps the id, the search and the hash. `/profile` opens the first tab.
- All in-app links (list, timeline, dashboard, edit links) read the path constants in `app.tsx`, which now come from `profile-pages.ts`.
- The e2e smoke test (a managed file) does not use these addresses; no change.

## Tests

- `app.test.tsx`: one Profile item and none of the five, Today first; all five tabs open and are marked together with Profile; add and edit pages keep the tab bar; old addresses redirect with id and search.
- The five "main menu leads to the list" tests now go through Profile and the tab; address assertions in the list, form, timeline and dashboard tests use the new paths.
