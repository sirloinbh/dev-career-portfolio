# Decide what a company theme may take from a homepage (#463)

Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/463 (epic #457). Decision record: [0004](../decisions/0004-company-themes.md).

## Purpose

Settle the brand, licence and contrast rules before any extraction code is written.

## Changes

| Area | Files                                   | Change                                                                                                                                       |
| ---- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Docs | `docs/decisions/0004-company-themes.md` | Allowed and forbidden values, token mapping and fixed tokens, WCAG AA contrast method with automatic repair, scoped-CSS-variable application |

## Open choice

Where a theme applies (recommendation A: only on a company-specific share link page) is pending the user, relayed by the coordinator.

## Verification

Documentation only; no app code or tests. Token names were checked against `node_modules/@sirloinbh/design-tokens/tokens.css`.

- `npm run check`: see the PR.
