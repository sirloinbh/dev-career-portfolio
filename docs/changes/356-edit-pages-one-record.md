# Edit pages load one record (#356)

Closes the frontend half of #356 (the endpoints came in #386). `EditItemPage` now reads the row from the list's cache entry when it is there (coming from the list shows the form at once, as before) and otherwise asks `GET /api/<entity>/:id`, so a direct link to an old record no longer downloads the whole list. A 404 shows "<Item> not found. It may already be deleted." The per-id query key starts with the list key, so saving (which refreshes the list) refreshes it too.

- `list-query.ts`: `listQuery` takes an optional third argument that reads the one row from the answer; careers, educations, projects, skills, certifications and applications pass it. A list without it (none left on the Edit shell) keeps reading the list.
- The six form test files' fake APIs answer `GET /api/<entity>/:id`; `item-form-page.test.tsx` checks that a direct link makes one request for one record and that a 404 shows the not-found text.

Not done: `cover-letter-form.tsx` and `cover-letter-questions.tsx` still find their row in the list (answers and questions have no single-item endpoint; the card names the six entities).
