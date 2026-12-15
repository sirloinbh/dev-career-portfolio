# Read inline style blocks for company theme extraction (#483)

The web page reader ignored `<style>` blocks, so a company homepage that writes its CSS in the page gave no colours to `POST /api/company-themes/extract`. For kind `homepage` the reader now also returns the contents of the page's `<style>` blocks as `inlineStyles`, and the extraction reads them together with the linked stylesheets. Posting reads are unchanged. No migration.

Limits match linked stylesheets: a block over 1 MiB is skipped, an empty block is skipped, and at most 10 blocks are kept.

| File                                              | Change                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------- |
| `backend/src/web-page.ts`                         | `inlineStyles()` and the `inlineStyles` field of the read result |
| `backend/src/routes/web-page.ts`                  | `inlineStyles` in the response schema                            |
| `backend/src/routes/company-themes.ts`            | Inline styles passed into `extractTheme`                         |
| `backend/src/openapi.ts`, `docs/openapi.json`     | Operation description and response schema                        |
| `backend/test/web-page.test.ts`                   | Inline blocks returned, limits applied, posting reads unchanged  |
| `backend/test/company-themes.integration.test.ts` | A page with only inline CSS saves a theme (runs in CI with a DB) |
