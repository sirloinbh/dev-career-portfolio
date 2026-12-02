# #370 Pin the date in the certification status test

## Why

The certification status test in `list-toolbar.test.tsx` expects only "Past" to be expired on the service date 2026-11-03, but the screen compares with the real today. From 2026-12-01 "Soon" is expired too, so the test failed and made the central sync PR #348 red.

## Changes

| File                                 | Change                                                               |
| ------------------------------------ | -------------------------------------------------------------------- |
| `frontend/src/list-toolbar.test.tsx` | Fakes only `Date` at 2026-11-03 in that test; `setup.ts` restores it |

## Tests

- `vitest run src/list-toolbar.test.tsx` passes.
