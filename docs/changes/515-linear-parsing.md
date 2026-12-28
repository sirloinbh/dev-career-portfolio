# Fetched pages and style sheets are read in linear time (#515)

## What changed

- `backend/src/linear-scan.ts` finds comments, tag blocks and tags in one pass, stopping where no closing mark is left. The page reader and the theme extractor use it instead of patterns that rescanned the rest of the text.
- CSS rules are read by one pass over the braces. Button selectors are matched name by name.
- A custom property longer than 500 characters is no longer filled into `var()`, and a colour value longer than 200 characters is ignored.

## Tests

`backend/test/linear-scan.test.ts` (2 MB and 1 MB worst-case inputs); the existing page and theme tests pass unchanged.
