# #536 Use the company theme's text colours on the shared page

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/536>

## Purpose

Headings, body text and borders on a themed share page kept the app's own colours. When the saved app theme and the device's mode differed, near-white text stood on a light theme background. The base styles read `--color-foreground`, which is computed once at the root, so setting `--foreground` on the wrapper did not reach them.

## Changes

- `frontend/src/company-theme-data.ts`: `themeStyle` sets each colour under both names, `--foreground` and `--color-foreground`, for all theme colours, not only the four in the card.
- `frontend/src/company-theme.tsx`: the preview's own workaround is gone, so the preview and the public page use the same rule.

## Verification

- `company-theme.test.tsx` checks the new variables on the wrapper's style.
- Real Chrome with a fake API at 390×844 and 1440×900, app theme × device mode in all four combinations: background, h1, h2, h3, text, muted text and borders had the theme's colours. With the old code the same check failed when the two modes differed.
- The editor preview's heading and borders had the theme's light colours with the app in dark and in light mode.
