# Edit and preview a company theme (#465)

Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/465 (epic #457). Decision record: [0004](../decisions/0004-company-themes.md).

## Purpose

Extraction is a guess. The owner needs to read a homepage, check what was taken, correct it and see it on a sample of the portfolio before using it.

## Changes

| Area     | Files                                                                         | Change                                                                                                                                                                                                               |
| -------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | `database/migrations/037_company_themes_extracted.sql`                        | `company_themes.extracted_tokens` (JSON text, nullable): the first reading of the homepage, kept so "Reset to extracted values" still works after edits. `NULL` for a theme made by hand                             |
| API      | `backend/src/routes/company-themes.ts`, `docs/openapi.json`                   | `extractedTokens` in every theme answer; the extract route stores it; a save never changes it                                                                                                                        |
| Screen   | `frontend/src/company-theme.tsx`, `frontend/src/company-theme-data.ts`        | `/company-themes`: read a homepage, pick a theme, edit every colour with a colour picker (light and dark), font, fallback style, radius and spacing, contrast warnings, adjusted colours after a save, reset, delete |
| Preview  | `frontend/src/company-theme.tsx`                                              | A sample of Home content and project cards inside one wrapper that carries the theme as scoped CSS variables (`themeStyle`), light or dark; the theme's one Google Fonts family is loaded while the screen is open   |
| Menu     | `frontend/src/app.tsx`, `frontend/src/pages.tsx`, `frontend/src/app.test.tsx` | "Themes" menu item and route                                                                                                                                                                                         |
| Docs     | `docs/data-format.md`                                                         | `extracted_tokens` in the export                                                                                                                                                                                     |

## Notes

- The preview uses plain elements with token classes, not the shared Button: the shared components and heading styles read the app's own light or dark mode, so inside a dark app a light preview would show unreadable text.
- `themeStyle` is the function the company share page (#466) will use to apply the theme.
- Contrast warnings are computed in the browser with the same pairs the server repairs on save. The server stays the authority: a save answers with the colours it adjusted.

## Verification

- `frontend/src/company-theme.test.tsx` (7): contrast ratios and warnings, theme to CSS variables, saved theme with notes and preview in both modes, a low-contrast edit warns / the save lists the server's adjustment / reset restores the extraction, reading a homepage selects its theme, a page with no colour saves nothing, delete after confirmation. `app.test.tsx` updated for the new menu item.
- Backend integration test extended (extraction keeps `extractedTokens`, an edit does not change it, a theme by hand has `null`); migration 037 applied twice on a throwaway PostgreSQL 17.
- Browser check on the running app (Vite + API on a throwaway database, one made-up theme): 1440x900 in light and dark, and 390x844 in an iframe of that width (no horizontal overflow, 373 = 373; the preview comes first on phones). The theme's serif font and radius show in the preview.
- `npm run check`: see the PR.
