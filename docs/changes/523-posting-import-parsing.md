# #523 Fix test, range and merge parsing in the posting workbook import

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/523>

## Purpose

The workbook import misread common cell text, so the shortlist filters could hide suitable postings, and one conflicting posting could undo the whole import.

## Changes

- Test status: only a negation next to the test word means "No test". The same syllable inside the words for "practical", "job" and "work" no longer counts.
- Years and salary: the unit may be repeated, amounts in units of 100 million won are converted to man-won (10,000 won), and `+`, an up arrow and a trailing `~` mean open-ended.
- A cell with a number that does not fit one range leaves the range empty and adds a warning to the preview. The cell's text is still saved.
- A posting in two sheets: the lowest and highest value are copied together, never one half alone. When both sheets have a range and they differ, the first sheet's range stays and the preview shows a warning.
- The merged row is validated again. If it is not valid, the second row is reported as an error and the first row is imported as it was.

## Decisions

- A range in the wrong order, such as 7 to 3 years, is now a warning with an empty range. Before, the whole row was refused.
- "1 to 2" with one unit of 100 million won shares the unit. An amount of 100 or more without a unit is read as man-won.
- A bare number without any unit is still not guessed; it gets a warning now.

## Verification

- `backend/test/job-posting-import.test.ts` covers each sample from the issue, other spellings, unused numbers, the test wording, two sheets that conflict or complete each other, and long repeated input. The last one found a slow pattern in the first version of this change, which was fixed.
- The database rules themselves are checked by the integration test in CI.
