# Read a public web page safely on the server (#458)

| File                                            | Change                                                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `backend/src/web-page.ts`                       | Guarded reader: address blocklist, pinned connection, checked redirects, size and time limits, HTML to text |
| `backend/src/routes/web-page.ts`                | `POST /api/web-page/read`, own rate limit, English errors                                                   |
| `backend/src/app.ts`, `backend/src/openapi.ts`  | Register the route and its operation                                                                        |
| `backend/test/web-page.test.ts`                 | No-network tests for every guard and the route                                                              |
| `docs/decisions/0003-reading-external-pages.md` | Decision record                                                                                             |
| `docs/openapi.json`                             | Regenerated                                                                                                 |
