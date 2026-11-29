# Draft application answers with the AI (#303)

## What changed

- Each uploaded form on the Resume screen has a "Draft with AI" button (`frontend/src/ai-draft-panel.tsx`, shown inside the form card of `application-form-upload.tsx`).
- `frontend/src/ai-draft.ts`: the prompt (form text, an instruction to read the data with `list_careers`, `list_educations`, `list_projects`, `list_certifications` and `list_skills` first, use only facts from it, one `### <question>` heading per answer), `splitDraft` (one block per heading), and `serviceDraftStream`, which turns `limit` and `error` events and cut-off streams into a `DraftError` message.
- The screen shows progress with the tools the AI read, a Stop button, the draft as one block per question with a notice that it is AI-written, must be checked and is not saved, and a clear message with a Retry button when the answer fails, is cut off, is rate-limited or is empty. A partial draft stays visible and is marked incomplete.
- Nothing is saved yet (#304).

## Where the AI call runs

User decision 2026-11-29 (option C): the backend calls shared-ai with a service token, and shared-ai got that path first (shared-ai#53, merged in #54).

- `POST /api/ai-draft` (`backend/src/routes/ai-draft.ts`): body `{ prompt }` (1 to 60000 characters). It calls `POST {AI_SERVICE_URL}/api/service/chat` with `Authorization: Bearer <AI_SERVICE_TOKEN>`, `messages: [{ role: 'user', content }]` and `context: { app: 'dev-career-portfolio', page: '/resume' }` (read tools only, no confirm step), and relays the event stream unchanged (start, text, tool_call, tool_result, limit, error, done). It stops the upstream call when the browser leaves or presses Stop, and after 120 seconds.
- Errors are fixed messages: 503 when `AI_SERVICE_URL` or `AI_SERVICE_TOKEN` is empty ("not connected yet"), 429 when shared-ai is busy, 502 when it cannot be reached or refuses the token. The token is never sent to the browser, logged, or put in a message.
- `frontend/src/ai-draft.ts`: `serviceDraftStream` posts to `/api/ai-draft` and reads the events (the same `parseEventBlock` the AI shell uses); `chatDraftStream` (cookie, browser to shared-ai) is gone, so the draft button no longer needs the deployed domain.
- `.env.example` lists `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` (names only).
- Not tested against the real shared-ai: the token and the deploy are user items, so the backend tests stub `fetch`. After deploy the user sets the two values on the server.

## Behavior notes

- Where the AI service is not connected, the draft fails with the server's message and a Retry button.
- Form text must be non-blank to draft.

## Tests

- `frontend/src/ai-draft.test.ts`: prompt, splitting, event handling with a stubbed `fetch` stream (text, tool call, limit, error, cut-off), the request goes to `/api/ai-draft`, a refused request shows the server message.
- `backend/test/ai-draft.test.ts`: the prompt goes to shared-ai with the bearer token and the stream comes back unchanged, 400 for a bad body, 503/429/502 without the token in the answer, env switch.
- `frontend/src/ai-draft-panel.test.tsx`: draft with one block per question and the notice, progress, failure and Retry, partial draft, empty answer, disabled states.
- Browser check at 390x844 and 1440x900 with a mock API (earlier round): layout and no horizontal overflow. The later transport change only removed the "deployed site only" note, so the layout is the same; a live draft was not shown because there is no AI service locally, and the stub tests cover it.
