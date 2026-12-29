# The API container gets every variable it reads (#521)

Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/521

## What changed

- `compose.yaml` already passes `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` to the API since #546, so it is unchanged here.
- `backend/test/compose-env.test.ts` fails when the backend reads a variable that the compose api environment does not name. `NODE_ENV`, `AUTH_DISABLED` and `SHUTDOWN_TIMEOUT_MS` are left out on purpose; the test says why.
- `.env.example` tags `AI_SERVICE_TOKEN` with `@ssm=/sirloinbh/dev-career-portfolio/ai-service-token`, so the server `.env` needs no copy. While that parameter does not exist, a deploy prints a warning and uses the `.env` value.

## Left for the user

- Creating the token and setting the values: #462.

## Verification

- `compose-env.test.ts` passes, and fails naming `AI_SERVICE_TOKEN` when that line is removed from a copy of `compose.yaml`.
- `docker compose config api` with both values in an env file shows both variables.
- `npm run format`, `npm run standards:check`, ESLint on the new test and the backend typecheck pass. The full lint, tests and build run in CI only (this PC is short of memory).
