# Draft application answers with the AI (#303)

## What changed

- Each uploaded form on the Resume screen has a "Draft with AI" button (`frontend/src/ai-draft-panel.tsx`, shown inside the form card of `application-form-upload.tsx`).
- `frontend/src/ai-draft.ts`: the prompt (form text, an instruction to read the data with `list_careers`, `list_educations`, `list_projects`, `list_certifications` and `list_skills` first, use only facts from it, one `### <question>` heading per answer), `splitDraft` (one block per heading), and `chatDraftStream`, which streams through `streamChat` and turns `limit` and `error` events and cut-off streams into a `DraftError` message.
- The screen shows progress with the tools the AI read, a Stop button, the draft as one block per question with a notice that it is AI-written, must be checked and is not saved, and a clear message with a Retry button when the answer fails, is cut off, is rate-limited or is empty. A partial draft stays visible and is marked incomplete.
- Nothing is saved yet (#304).

## Where the AI call runs (open)

User decision 2026-11-29 asked for a backend call with a service token. Reading shared-ai (read-only): it has no service-caller path. `/api/chat` accepts only the shared-auth session cookie, and the only other entry is the stdio MCP over SSH. So this PR keeps the transport behind a `DraftStream` function and ships the browser transport (`chatDraftStream`, the same cookie path the AI shell uses). The choice (browser, direct Anthropic call from the backend, or a service path added to shared-ai) was sent to the coordinator; this PR waits for the answer.

## Behavior notes

- The button is disabled with a note where there is no AI service (local, IP and foreign hosts), because the transport needs the deployed domain. Tests and the browser check use a stub.
- Form text must be non-blank to draft.

## Tests

- `frontend/src/ai-draft.test.ts`: prompt, splitting, event handling with a stubbed `fetch` stream (text, tool call, limit, error, cut-off).
- `frontend/src/ai-draft-panel.test.tsx`: draft with one block per question and the notice, progress, failure and Retry, partial draft, empty answer, disabled states.
- Browser check at 390x844 and 1440x900 with a mock API: the disabled state, layout and no horizontal overflow. A live draft was not shown because there is no AI service locally; the stub tests cover it.
