# #544 Say that a merge to main deploys

- Issue: https://github.com/sirloinbh/dev-career-portfolio/issues/544 (epic #514)
- Branch: `docs/544-merge-deploys`

## Purpose

The project instructions said that a merge leaves production alone, but `deploy/autodeploy.sh` deploys every green `main` commit, migrations included. An agent that believes the old text could merge a migration before the server is ready for it.

## Changes

- `AGENTS.project.md` and `skills/dev-career-portfolio-implementation/SKILL.md` (copy synced): a merge is a production deploy, server prerequisites go under "Check before merging", and the deployed commit is checked afterwards.
- The sub-repository steps are gone from the skill, `docs/project-setup.md`, `frontend/README.md` and `backend/README.md`. There is one repository (ADR-0022), and the scripts those steps named no longer exist.
- `docs/next-steps/README.md` rewritten to the current state: only #462 and #447 wait for the user.
- Two old records (`docs/changes/1-agent-auto-merge.md`, `docs/daily/2026-12-06.md`) repeated the false statement; each has a dated correction.
- New daily note: `docs/daily/2026-12-29.md`.

## Not done

- `docs/changes/bootstrap.md` and `docs/daily/2026-10-19.md` still record that the sub-repositories were created. That is history and says nothing about deploys.

## Verification

See the PR body.
