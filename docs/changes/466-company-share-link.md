# Company share link: theme and tailored resume (#466)

Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/466 (epic #457, with epic #456). Decision record: [0004](../decisions/0004-company-themes.md).

## Purpose

The end product of both epics: one link per application that shows the tailored resume (#460) in the company's theme (#464).

## Changes

| Area     | Files                                                                        | Change                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | `database/migrations/039_share_link_theme_variant.sql`                       | `share_links.company_theme_id` and `resume_variant_id`, both nullable ids with no foreign key, like the ids in `items`: a foreign key would block the data import that empties the exported tables. The route checks them on create; a deleted theme or variant is left out of the public answer. `share_links` is not exported, so `docs/data-format.md` is unchanged |
| API      | `backend/src/routes/share.ts`, `backend/src/openapi.ts`, `docs/openapi.json` | `POST /api/share-links` takes `companyThemeId` and `resumeVariantId` (a link of only a variant is allowed; an unknown id is a 404). `GET /api/share/:token` adds `companyTheme` (`{ tokens }`) and `resumeVariant` (`{ id, body }`), each `null` when not named                                                                                                        |
| Public   | `backend/src/routes/share.ts`                                                | The theme is read back through `themeTokensSchema`, so only colours, one listed font, a radius and a density can reach the page; a stored theme that no longer parses is left out. The variant answer has its text only, never the coverage report                                                                                                                     |
| Page     | `frontend/src/share-page.tsx`, `frontend/src/share-data.ts`                  | `themeStyle` on one wrapper of the page in the visitor's light or dark mode, the theme's one font loaded, and a "Resume" section with the variant as Markdown. Still `noindex, nofollow`, `no-store` and `no-referrer`                                                                                                                                                 |
| Screen   | `frontend/src/share.tsx`                                                     | "Company page" group on the Share screen: pick a theme, then an application and one of its tailored resume versions. The preview and the link list show both                                                                                                                                                                                                           |
| Shared   | `frontend/src/company-theme-data.ts`, `frontend/src/company-theme.tsx`       | The font loader moved to `useThemeFont` so the editor and the share page use one                                                                                                                                                                                                                                                                                       |
| Tests    | `backend/test/company-themes.integration.test.ts`                            | Takes the portfolio lock: it empties `company_themes`, which the new share integration test reads                                                                                                                                                                                                                                                                      |

## Notes

- The public Home page and the signed-in app keep the normal look; only the page of a link that names a theme is themed.
- The wrapper takes the visitor's `prefers-color-scheme`, not the app's saved choice, because the visitor has no app choice.

## Verification

- `backend/test/share.test.ts` (+4): the public answer holds only the named theme tokens and variant text, never coverage; unparsable stored tokens are dropped; id validation and a variant-only link; a missing theme or variant is a 404 and makes no link. Integration test (needs `TEST_DATABASE_URL`, run by CI): only the named theme and variant, deleting the theme keeps the link, a revoked link is 404.
- `frontend/src/share.test.tsx` (+3): the screen sends the chosen ids, the public page applies scoped variables, loads the font and shows the resume, and a plain link keeps the normal look.
- `npm run check`: see the PR.
