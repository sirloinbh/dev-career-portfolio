# #367 Project skills as tags in a combobox, with the count against 30 (step 2 of 3)

The project form's "Skills used" was a checkbox for every skill. It is now `TagInput` (`frontend/src/ui-local/tag-input.tsx`): the chosen skills show as removable tags, a combobox (the managed `components/ui/combobox`) filters the skills list as you type, and a counter shows `n / 30 selected` and locks adding at the limit.

- Pick an option, press Enter on typed text, or press **Add skill**. A name already in the skills list (letters and spaces ignored) picks that skill; a new name is created as Other, level 1, as before (#225).
- Enter on typed text no longer submits the project form (unchanged rule, now in `TagInput`).
- The combobox does not offer an option that exactly equals the typed text, so the typed name goes through Enter or the button.
- The saved data is unchanged: `skillIds` in the order they were added.

Local fallback: `ui-local/tag-input.tsx` (replace with the design-system version when sirloinbh/design-system#120 ships).

Still open on #367: character counters with inline validation, month-picker where it fits, and the sticky Save/Cancel bar (step 3).
