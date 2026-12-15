# Link the application card to the tailoring screen (#482)

The application card now has a Tailor link next to Questions and Edit. It opens `/applications/:id/tailor`, the tailoring screen built under #456. The postings list uses the same card, so it gets the link too.

| File                                      | Change                                                |
| ----------------------------------------- | ----------------------------------------------------- |
| `frontend/src/applications.tsx`           | Tailor link on the card                               |
| `frontend/src/application-data.ts`        | `tailor` added to `ApplicationPaths`                  |
| `frontend/src/app.tsx`                    | `tailor` path for the application and posting screens |
| `frontend/src/lib/icons.ts`               | `TailorIcon`                                          |
| `frontend/src/application-board.test.tsx` | Test: the link points at `/applications/<id>/tailor`  |
