# Take a company theme from a homepage and keep it (#464)

Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/464 (epic #457). Decision record: [0004](../decisions/0004-company-themes.md).

## Purpose

A company theme must come from the real site, not be typed by hand. The extraction and contrast functions, the table, the CRUD API, the export line and the call that reads a homepage through the web page reader (#458).

## Changes

| Area     | Files                                                                                                       | Change                                                                                                                                                                                                                                                            |
| -------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logic    | `backend/src/theme-tokens.ts`                                                                               | Pure functions: HTML and CSS text in, tokens out (brand colour, background, text, one radius, density, a free font); WCAG AA contrast check and automatic repair for light and dark; the other mode is derived when a site shows one; a Zod schema for the tokens |
| Database | `database/migrations/036_company_themes.sql`                                                                | `company_themes` (optional `application_id`, `homepage_url`, `tokens`, `source_notes`). `tokens` is JSON text with a CHECK, not jsonb, because the data export allows only scalar and list cell values                                                            |
| API      | `backend/src/routes/company-themes.ts`, `backend/src/app.ts`, `backend/src/openapi.ts`, `docs/openapi.json` | List (optionally per application), read, create, replace, delete. Every save repairs contrast and answers with the list of adjusted colours                                                                                                                       |
| Export   | `backend/src/routes/data.ts`, `docs/data-format.md`                                                         | `company_themes` in `dataTables`, after `applications`                                                                                                                                                                                                            |

## Fetch

`POST /api/company-themes/extract` (`{ homepageUrl, applicationId? }`) calls `readWebPage(url, 'homepage')` from #458 (all its address, redirect, size and time guards apply), takes the `theme-color` and the linked stylesheets, runs `extractTheme` and saves the result. A page with no usable colour saves nothing and answers `companyTheme: null` with the reason in `notes`. It has its own limit of 20 reads a minute, like the page reader. Page text from the reader is not used. The reader returns no raw HTML, so `<style>` blocks inside the page are not read; linked stylesheets and `theme-color` are.

## Rules kept

Only colours, a font family name from a fixed free list, a radius of 0 to 24 px and a density are stored. Values are parsed to typed hex colours, so no stored string carries CSS or a URL. Page text is never kept (a test checks the slogan of a sample page does not appear in the result). A page with no saturated colour gives no tokens, so the default theme stays.

## Verification

Tests (no network; saved sample HTML and CSS in `backend/test/fixtures/themes/`):

- `theme-tokens.test.ts` (8): colour parsing, WCAG ratio, extraction from a homepage with a `theme-color` meta, a paid font mapped to its closest free one, a dark site getting a light set, a page with no usable colour, a pale brand colour being adjusted and listed, every background/text combination ending with a passing theme, a hand-edited theme repaired, bad tokens refused.
- `company-themes.test.ts` (6): input validation before any query; extraction with a fake transport refuses a bad address and a private host, saves nothing for a page with no colour, and reports an unreachable page.
- `company-themes.integration.test.ts` and `data-transfer.integration.test.ts`: run against a throwaway local PostgreSQL 17 with all migrations applied (the table in the export round trip; migration run twice is safe; a non-object `tokens` value is refused by the CHECK).

Commands: see the PR for the `npm run check` result.

## Limits

Inline `<style>` blocks are not read (see Fetch). An export file made before this table has no `company_themes` key and still imports (the key joins `tablesAddedLater`).
