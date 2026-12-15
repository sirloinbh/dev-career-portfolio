# Decision: a public Home page at `/` (#452)

Status: chosen by the user on 2026-12-16.

## Context

[0001](0001-portfolio-sharing-access.md) put the whole app behind the shared sign-in, with one public route for share links. The owner's resume now lists `https://dev-career-portfolio.daysofme.com/` as their blog, so the address must open on their introduction and resume without a sign-in.

## Decision (user, 2026-12-16)

- The first menu is **Home**: the one-line introduction, the self-introduction and the resume. Today moves to `/today` as the second menu.
- A visitor without a session sees the same Home content at `/`, without the app shell and with a Sign in link. If the session check fails, `/` still shows the public page. Every other address stays behind the sign-in, as in 0001.
- The texts are stored in the database (`app_settings` keys `home.headline`, `home.introduction`, `home.resume`) and edited in the app at `/home/edit`. They are not in the repository.
- The public page shows whatever the owner writes, including the email and the phone number in the resume (the user chose to show both).
- Search engines may index the Home page. Share pages stay `noindex`.

## How it is built

- `GET /api/home` is registered before the sign-in guard, next to `GET /api/share/:token`. It answers GET only and reads only the three home keys, so other settings never reach it. `Cache-Control: no-cache`, so an edit shows at once.
- `PUT /api/home` is behind the guard like every other write.
- The texts are Markdown, shown by the shared Markdown component, which never turns text into HTML. Raw HTML and tables show as plain text.

## Consequences

- Two public routes instead of one: `GET /api/share/:token` and `GET /api/home`. Both are read-only and covered by tests that a visitor without a session cannot write.
- A visitor at `/` costs one `/api/me` check; a signed-in owner at `/` costs two (the entry and the managed sign-in gate each check once).
