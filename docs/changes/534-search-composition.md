# #534 Stop list search boxes from resetting during Korean typing

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/534>

## Purpose

The list search and the posting filters show the text in the URL. React Router wrapped each URL update in a React transition, so the box was reset to the old text between keys.

## Reproduced

Production build, headless Chrome, 400 made-up postings, composition sent through Chrome's input method interface (`Input.imeSetComposition`), at 390×844 and 1440×900:

| Typed                                | Before (examples)            | After                              |
| ------------------------------------ | ---------------------------- | ---------------------------------- |
| 구름데이터                           | `ㄱ르름름ㄷ데뎅데이이ㅌ터터` | `구름데이터` in all 4 runs         |
| `hanbit soft 123456` without a pause | `hanbit oft 246`             | `hanbit soft 123456` in all 4 runs |

## Changes

- `frontend/src/app.tsx`: `<BrowserRouter useTransitions={false}>`, as in cert-manager. It covers every list search and the posting filters.
- `e2e/search-composition.spec.ts`: the same check in CI, on the desktop and the phone project.

## Decisions

- The router option instead of local text state in each search box: one line, and no second copy of the text to keep in step with the URL.
- While a page's code loads for the first time, the content area shows its placeholder instead of the previous page. The menu and header stay.

## Verification and limits

- The composition went through Chrome's input method interface, not through the Windows Korean IME with a real keyboard. That last check by hand is still open.
