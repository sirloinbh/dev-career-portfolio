# #543 Make Compose stop when the owner's user id is missing

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/543>

## Purpose

The API refuses to start without `OWNER_USER_ID` when its database role skips row-level security, which is always so under Compose. `.env.example` and the README did not name it, and `compose.yaml` passed an empty value, so a fresh checkout ended in a restarting `api` container with no hint.

## Changes

- `compose.yaml`: `OWNER_USER_ID` is required (`${OWNER_USER_ID:?...}`). Compose stops with a message that names it.
- `.env.example`: the key, empty, with a comment on where the id comes from.
- `README.md`: the Run section says to set it, and names the local run without the sign-in.

## Effect

Compose reads the whole file for every command, so `docker compose up -d db` and `scripts/backup.ps1` also need the value in `.env`. `npm run dev` does not read it when the sign-in is off.

## Verification

- `docker compose config`: exit code 1 and a message naming `OWNER_USER_ID` when it is empty; exit code 0 when it is set.
- `backend/test/compose-env.test.ts` checks both files.
