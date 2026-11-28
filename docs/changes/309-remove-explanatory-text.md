# #309 Remove explanatory, example and motivational text

- Issue: [#309](https://github.com/sirloinbh/dev-career-portfolio/issues/309) (tracking: sirloinbh/project-standards#1216; rule: design-system `docs/guidelines.md`, "Screen text rule")

## Changes — 2026-11-29

Search used: `description=`, `e\.g\.`, `placeholder=`, `aria-describedby`, `-hint` ids and `text-muted-foreground` paragraphs in `frontend/src` (not tests, not the UI kit).

Removed:

- Page descriptions on every list, form, dashboard, timeline, resume, share, settings and today page (`description` is gone from `ItemListPage` and `ItemFormPage`), including "Company name and status are all you need. The rest can stay empty." style lines and "Change what you need, then save.".
- Every input placeholder (`e.g.` examples, "Services, role, and technologies used", note prompts) and the matching helper parameters.
- Hint lines under fields and their `aria-describedby`: empty end, deadline and expiry date hints, GPA hint, project organization and link hints, cover letter character limit hint, skill proficiency hint.
- The "The order here is the saved order." sentence under Add question.

Kept: labels, errors, empty-state text that names the next step, status text, dialog consequence text, the "N of 10 questions" count.

Tests: tests that asserted the removed hints and descriptions are removed or trimmed.
