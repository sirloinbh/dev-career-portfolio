# #62 Remove the minimatch override

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/62>

## Purpose

The `minimatch` override from #58 forced 11.0.4 under `eslint`, `typescript-eslint` and `eslint-plugin-jsx-a11y-x` because they declared `^10`. They now accept 11, so the override only blocks newer fixes.

## Check (2026-12-20)

- `eslint` and `@eslint/config-array` declare `minimatch ^11.0.5`; `@typescript-eslint/typescript-estree` declares `^11.0.1`; `eslint-plugin-jsx-a11y-x` 0.2.1 no longer depends on minimatch (central #1688, synced in #488).

## Changes

- `package.json`: removed the three `minimatch` entries from `overrides`. `overrides.playwright-core` stays (central managed field).
- `package-lock.json`: refreshed with `npm install --ignore-scripts --package-lock-only`. One `minimatch` 11.0.19 for the eslint family (was 11.0.4 plus a nested 11.0.9 under `glob`).

## Decision

- No central change was needed. The sync only sets managed leaf fields (`overrides.playwright-core`); it never held the `minimatch` keys, so removing them is an app-local edit.

## Notes

- `rimraf` 3 (via `flat-cache`) still uses `minimatch` 3.1.5. It is not affected by GHSA-g3hv-75wg-m249 (11.x line only) and `npm audit` lists no minimatch advisory.
- `npm audit` still reports other advisories (vite, semver, ...) that are outside this card.
