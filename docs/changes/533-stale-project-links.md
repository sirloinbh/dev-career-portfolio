# #533 Refresh the project list after a skill or career is deleted

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/533>

## Purpose

Deleting a skill or a career changes project rows on the server, but the cached project list kept the deleted id. The next save of such a project failed with "Skill not found", and nothing on the screen explained it.

## Changes

- `frontend/src/list-query.ts`: a write to skills or careers also refreshes the project list, and a write to projects also refreshes the skill list (its usage figures).
- `frontend/src/project-data.ts`, `projects.tsx`: before a save, the form leaves out a career that is gone, and skills the project came with that are gone.

## Decisions

- A skill added in the open form is always sent, also when the skill list has not caught up. Filtering every id would drop a new skill without a word when the refresh after "Add skill" fails.
- Nothing is dropped while a list has not loaded.

## Verification

- New tests in `list-query.test.tsx` and `project-form.test.tsx`.
- Prettier, ESLint on the changed files, the frontend typecheck and the `list-query`, `project-form`, `projects` and `skill-form` tests (45) passed locally. The full suite was left to CI because this PC is short of memory.
- Browser check of the production build in headless Chrome at 390×844 and 1440×900, with a fake API that refuses unknown skills: delete a skill, then edit and save a project that used it, while the project list cannot be refetched. The save succeeds without the skill.
