# #535 Lead to a new share link

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/535>

## Purpose

After Create link, the link appeared at the top of a long page while the user was at the bottom, with no focus move or message, and on a phone the field shrank to almost nothing. The link is shown only once, so creation could look failed.

## Changes

- `frontend/src/share.tsx`: focus moves to the new link, which scrolls it into view and selects it, and the notice says "Link created.". Below `sm` the link has its own full-width line above the buttons.
- `e2e/menu-pages.spec.ts`: creates a link and checks focus, visibility, width and overflow, also in the phone project.

## Verification

- `share.test.tsx` checks the focus, the selection and the message.
- Real Chrome with a fake API at 375×812, 390×844 and 1440×900, with 25 projects so the page scrolls: from the button at the bottom the page returned to the top, and the link was focused, in view and 309, 324 and 755 px wide, with no sideways scroll.
- The e2e test runs in CI only. No screen reader was used; the message is in the always-mounted `role="status"` region.
