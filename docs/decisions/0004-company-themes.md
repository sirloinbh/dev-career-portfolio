# Decision: company themes derived from a homepage (#463)

Status: proposed on 2026-12-16 for epic #457. The one open choice (where a theme applies) is marked below and goes to the user through the coordinator. Everything else is a rule for the owner's own portfolio and needs no user choice.

## Context

The owner can share a portfolio page for one company. The epic wants that page to look like the company's site. The app has one look: `@sirloinbh/design-tokens` (`tokens.css`, black and white, Pretendard). That package is a managed dependency and must not be edited here.

Taking a site's look raises two questions: what may be copied (brand and licence), and whether the result is readable (contrast). This record settles both before extraction (#464) is built.

## What may be taken

Only values that are facts about a style, never content:

| Taken                                             | Not taken, ever                               |
| ------------------------------------------------- | --------------------------------------------- |
| Colours (primary, background, text, accent)       | Logos, icons, favicons, images, illustrations |
| Font family **names**                             | Font files, `@font-face` sources              |
| Corner radius (one value)                         | Page text, headings, slogans, product names   |
| Spacing scale (a density of tight, normal, loose) | Layout, grid, section order, animations       |

Rules:

- The extractor reads the CSS and meta tags of the one page the owner names (through the web page reader of #458, which already limits hosts and size). It stores only the derived tokens and the source URL, not the page.
- A font name is used only when it is freely licensed and served by Google Fonts (checked against a fixed allow-list kept in `backend/src/theme-tokens.ts`). Any other name falls back to the closest system stack (`sans-serif`, `serif` or `monospace` by the original family's generic keyword, else the app's Pretendard stack). A font is loaded from Google Fonts only on the themed page, and only the one family.
- No value is copied as raw CSS. Each candidate is parsed into a typed value (colour as OKLCH, radius in 0 to 24 px, density from a fixed list) and anything that does not parse is dropped. This keeps the stored theme from carrying script or `url(...)`.

## Token mapping

A theme may override these shared tokens and nothing else:

| Shared token                                                | Source on the homepage                                                                          |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `--primary`, `--ring`, `--sidebar-primary`                  | The brand colour (`theme-color` meta, else the most used saturated colour of buttons and links) |
| `--primary-foreground`                                      | Computed (black or white), never read                                                           |
| `--accent`, `--accent-foreground`                           | A tint of the brand colour, computed                                                            |
| `--background`, `--card`, `--popover`                       | The page background colour                                                                      |
| `--foreground`, `--card-foreground`, `--popover-foreground` | The body text colour                                                                            |
| `--muted`, `--secondary`, `--border`, `--input`             | Mixed from background and foreground, computed                                                  |
| `--muted-foreground`                                        | Mixed from foreground, computed                                                                 |
| `--radius`                                                  | The most common button radius                                                                   |
| `--font-family-sans`                                        | The body font name plus the fallback stack above                                                |
| `--page-x`, `--section-gap`, `--stack-gap`                  | Density: tight (0.75x), normal (1x), loose (1.25x) of the shared values                         |

Fixed, never overridden: `--destructive`, `--success`, `--warning` and their foregrounds (status meaning must stay recognisable), `--touch-target`, `--border-width`, z-index, motion tokens and `--content-max`. The owner can edit every overridable value by hand in the theme editor (#465) before it is used.

A theme holds a light set and a dark set. When the site shows only one mode, the other is derived: the dark set swaps background and foreground and lowers the brand colour's lightness until it passes the contrast rule.

## Contrast rule

Method: WCAG 2.x relative luminance on the sRGB value of each OKLCH colour, ratio `(L1 + 0.05) / (L2 + 0.05)`.

| Pair                                                               | Minimum           |
| ------------------------------------------------------------------ | ----------------- |
| `foreground` on `background`, `card`, `popover`                    | 4.5 : 1           |
| `muted-foreground` on `background` and on `muted`                  | 4.5 : 1           |
| `primary-foreground` on `primary`, `accent-foreground` on `accent` | 4.5 : 1           |
| `primary` on `background` (links, focus ring, icons)               | 3 : 1             |
| `border` on `background`                                           | none (decorative) |

The check runs on both the light and the dark set. A failing pair is repaired automatically, in this order: for a text colour, move its OKLCH lightness away from the background in steps of 0.01 until it passes (a text colour may end black or white); for `primary`, do the same against the background. The editor shows which values were adjusted and the final ratios. A theme that still fails after adjustment (cannot happen once black and white are allowed for text) is not saved.

## How a theme is applied

- The page renders its content inside one wrapper element, `<div data-company-theme>`, with the overridden tokens as inline CSS custom properties (`style="--primary: ...; --radius: ..."`). The wrapper also sets `class="light"` or `class="dark"` to follow the visitor's mode, so the shared `tokens.css` rules for the other mode do not leak in.
- Because tokens are CSS variables, every shared component inside the wrapper follows the theme with no change to a managed file, to Tailwind config or to the design-system package.
- Portals (dialogs, popovers) render outside the wrapper and keep the normal look; the themed page uses none.
- The values written into `style` come only from the typed, validated theme, so no stored string reaches the page unparsed.

## Open choice for the user

**Where does a theme apply?**

- **A (recommended):** only on a company-specific share link page. The Home page and the signed-in app keep the normal black-and-white theme. A themed page is the thing sent to that company, and the owner's own pages stay stable.
- B: also as a preview toggle inside the app. More surface for little gain.
- C: as the app's own theme. Rejected: it changes the design system's one-theme rule (ADR-0008 in project-standards).

Until the user answers, #465 (editor and preview) and #466 (share link) are written for A. #464 (extraction) does not depend on the answer.

## Consequences

- No new package: colour maths is small enough to write and test in `backend/src/theme-tokens.ts`.
- The extractor never stores third-party content, which keeps the licence question out of the database and the export.
- Adjusted colours may differ a little from the company's real ones; correctness of contrast wins over matching the brand exactly.
