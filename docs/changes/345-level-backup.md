# Include the Level data in the app backup (#345)

The export and import file now carries the Level menu data (#343) in an optional top-level `level` section, using the central helper `backend/src/standard/level.ts` (project-standards#1283, #1285).

| File                                             | Change                                                                                                                                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routes/data.ts`                     | `level: levelBackup.optional()` in `importFile`; `exportLevel(client)` in the export snapshot; `restoreLevel(client, level, 'replace')` inside the import transaction, after the data tables |
| `backend/test/data-transfer.integration.test.ts` | A backup with Level data restores to the same `GET /api/level` view; a file without the section leaves the Level tables unchanged; a broken section is refused and changes nothing           |
| `docs/data-format.md`                            | Describes the `level` section                                                                                                                                                                |

The file version stays 1 because the section is optional. The Level tables stay out of `tables` and `dataTables`, so the data-table TRUNCATE does not touch them. The import is a replace, so the mode is `replace`.
