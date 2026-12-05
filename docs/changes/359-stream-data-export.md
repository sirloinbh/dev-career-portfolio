# Stream the data export (#359)

The export built every table with one `jsonb_agg` and returned one parsed object, so every uploaded file sat in memory about 1.3 times at once.

| File                                             | Change                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routes/data.ts`                     | `GET /api/data/export` reads each table through a SQL cursor in the same `REPEATABLE READ` snapshot and writes the JSON as rows arrive (200 rows per fetch, 5 for tables with files), honouring back-pressure. A failure after the first bytes cuts the connection. Import inserts 500 rows per statement in the same single transaction. |
| `frontend/src/settings.tsx`                      | The export text says share links and the audit log are not included.                                                                                                                                                                                                                                                                      |
| `backend/test/data-transfer.test.ts`             | Fake-pool tests: batch sizes, one valid version 1 document, and a cut download on failure.                                                                                                                                                                                                                                                |
| `backend/test/data-transfer.integration.test.ts` | A database with 100 attachments exports and re-imports to identical tables (runs in CI).                                                                                                                                                                                                                                                  |
| `docs/data-format.md`                            | New "Streaming" section.                                                                                                                                                                                                                                                                                                                  |

## Bug found on the way

`encode(data, 'base64')` wraps lines every 76 characters, so an export with a file larger than about 57 bytes could not be imported again ("data must be base64 text"). The export now strips the newlines and the import ignores `\r`/`\n` in `attachments.data` and `application_forms.data`, so earlier exports restore too.

## Memory bound

Peak server memory for the rows is about one batch: at most 5 files x 6.7 MB (base64) is about 34 MB for the file tables, and 200 small rows for the others, regardless of how many attachments exist. This is a bound from the batch sizes; it was not measured because there is no local PostgreSQL (CI runs the 100-attachment round trip).

## Not done

- Import still parses the whole body with `express.json` (needs a streaming parser package, which needs the user's OK). The ZIP / JSON-lines format was not adopted: the file format and version 1 stay the same, so old files still import and nothing else changes.
