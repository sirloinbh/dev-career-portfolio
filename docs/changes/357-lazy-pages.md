# Lazy-load the pages (#357)

Part of the "Raise the engineering level" epic (project-standards#1329). Every screen except Today, including the Resume, Share, Branding, Level and the public shared page are separate chunks now; the start page stays in the entry bundle.

- `frontend/src/lib/lazy-page.tsx`: `lazyPage(load)` wraps `React.lazy`; after `preload()` has run the page renders at once.
- `frontend/src/pages.tsx`: the lazy pages and `preloadPages()`. `app.tsx` calls it when the browser is idle (a 2 s timer where `requestIdleCallback` is missing) and shows a loading skeleton inside `Suspense` meanwhile.
- The tests that open pages through the app preload the chunks once.
- Entry bundle: 555 kB (173 kB gzip) after; about 205 kB (47 chunks, shared libraries included) moved out of it, so it was about 760 kB before. The Today page stays in the entry bundle. Not done: a separate entry for the public share page (/share/:token is lazy now but still loads the entry with the shell and query setup), and Profile tab prefetch on menu hover.
- Not done: a retry UI for a chunk that fails to load (the next navigation imports it again).
