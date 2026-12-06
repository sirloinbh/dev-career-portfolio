# Make app-owned code compile under the strictest flags (#361)

The shared `@sirloinbh/tsconfig/strictest.json` preset turns on `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch` and `noPropertyAccessFromIndexSignature`. This change fixes the app-owned code so it compiles under that preset, without `!`, `@ts-ignore`, `@ts-expect-error` or new `as` casts.

| Area                  | Change                                                                                                                                                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Index-signature reads | `.name` reads of `process.env`, `Record<string, unknown>` rows and JSON bodies became `['name']`.                                                                                                                                                                                                                                     |
| Backend routes        | `applications`, `projects` and `share` check the first `INSERT`/`UPDATE ... RETURNING` row (throw, or `notFoundError()` when the row vanished) instead of reading `rows[0]` unchecked.                                                                                                                                                |
| `createApp` options   | Optional options accept `undefined` (`auth`, `toolsPublicKey`, `certManager`, `aiService`, `requestsPerMinute`); `apiRateLimit` gets the key only when it is set.                                                                                                                                                                     |
| Frontend              | `TextControl.known`, `AiDraftPanel.stream`, `TabItem.activePaths`, `ListQuery.one`, `Attachment.kind`, `useServerForm` options and `DateRangePicker` props accept `undefined`. `DateRangePicker` passes `min` only when the start is a date. Moving a cover-letter question checks both cards; `flatFieldOf` checks the path segment. |
| Tests                 | `backend/test/must.ts` and `frontend/src/test/must.ts` (`must(value)` throws a clear message on `undefined`/`null`) replace unchecked `rows[0]` / `items[0]` reads.                                                                                                                                                                   |

No runtime behavior changes.

## Not in this PR

- The preset is not extended by the app `tsconfig.json` files yet: they are centrally managed (`.standards/manifest.json`), so the central tsconfig has to switch first. `tsconfig.strict-local.json` (untracked) was only the local check.
- Errors remain in managed files (`backend/src/standard/**`, `backend/test/standard*`, `frontend/src/lib/*`, `frontend/src/components/**`, `frontend/vite.config.ts`). They are fixed in `project-standards` and arrive by sync.
- App-owned lines that only fail because of a managed type: `backend/src/ai-tools.ts` (`defineTool` / `ToolInput` in `standard/tools.ts`), `backend/src/app.ts` (`meHandler` from `@sirloinbh/auth-client` and `express.RequestHandler`), `backend/src/server.ts` (`sharedAuth()` type) and `backend/test/sign-in.test.ts`.
