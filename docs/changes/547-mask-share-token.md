# Share link tokens stay out of the API log (#547)

| File                             | Change                                                                    |
| -------------------------------- | ------------------------------------------------------------------------- |
| `backend/src/app.ts`             | The request log writes a placeholder for the token of `/api/share/:token` |
| `backend/test/share-log.test.ts` | Holds it                                                                  |
