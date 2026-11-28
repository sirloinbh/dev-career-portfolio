# #296 Show skills grouped by level

- Issue: [#296](https://github.com/sirloinbh/dev-career-portfolio/issues/296)

## Changes — 2026-11-29

- Skills list: a "Group by" select (Category / Level). The choice is kept in the address as `?group=level`; Category is the default and leaves the address clean. The search, filter and sort parameters are kept when the switch changes.
- Level view: one group per level from Expert (5) to Beginner (1), each with the level name, the criterion text from `proficiencyLevels` and the skill count. Empty levels are skipped. Every skill appears under exactly one level and keeps its category label.
- Resume: skills are now ordered by level (Expert first) instead of by category; each entry still shows its category and level. New helper `groupSkillsByLevel` in `skill-data.ts`.
- No database or API change.

## Tests

- `skills.test.tsx`: Level view headings and order, meaning text, empty levels skipped, category on each skill, restore from the address, return to the default; `groupSkillsByLevel`.
- `resume-document.test.ts`: skills listed by level.
