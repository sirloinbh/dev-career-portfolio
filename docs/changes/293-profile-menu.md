# #293 Group education, career, projects, skills and certifications into one menu with tabs

- Issue: [#293](https://github.com/sirloinbh/dev-career-portfolio/issues/293)
- User decision 2026-11-29: keep the old page paths and add an "active on these paths" option to the shared app shell (option B). It shipped as `NavItem.activePaths` in design-system v1.2.0 (sirloinbh/design-system#104) and arrived here through a standards sync.

## Changes — 2026-11-29

- The main menu has one "Profile" item (second, after Today) instead of five. It points at the first tab (`/educations`) and, through `activePaths`, is marked on all five areas: `/educations`, `/careers`, `/projects`, `/skills` and `/certifications` and every page below them.
- New tab bar `ProfileLayout` (`frontend/src/profile-tabs.tsx`, built on the existing `NavTabs`; the areas are listed in `profile-areas.ts`) above the list, add and edit pages of the five areas. The tab of the current page is marked from the address, so a reload and the back button keep it; the row scrolls sideways at phone width (`NavTabs`).
- **Addresses are unchanged**: `/careers`, `/careers/new`, `/careers/:id/edit` and the rest keep working, so edit links, the timeline and the dashboard links need no change.
- The e2e smoke test (a managed file) does not use these addresses; no change.

## Tests

- `app.test.tsx`: one Profile item and none of the five, Today first; Profile and the tab are marked together on all five areas and Profile is not marked on another page; add and edit pages keep the tab bar and mark their own tab.
- The five "main menu leads to the list" tests now go through Profile and the tab.
