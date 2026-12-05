# #367 Date range with an Ongoing switch on the career, project and education forms (step 1 of 3)

The three forms used two native `type="date"` inputs. They now use `DateRangePicker` (`frontend/src/ui-local/date-range-picker.tsx`): two text fields with the managed calendar popover (`components/ui/date-field`), so no field needs the browser's native picker.

- Career and Project: an **Ongoing** switch locks and clears the end date. An empty end date still saves as `null` and shows as Present / Current. A new form starts with Ongoing on.
- Education: no switch; the end (graduation) date stays locked by the Enrolled status, as before.
- The calendar does not offer days before the start date. The server still validates every rule.
- `typedDate` is no longer used by these forms (the fields are text now, so a half-typed date is sent as typed and the server refuses it). It stays for the other forms.
- `frontend/src/test/setup.ts` gets a `ResizeObserver` stub, which a Radix switch inside a form needs in jsdom.

Local fallback: `ui-local/date-range-picker.tsx` (replace with the design-system version when sirloinbh/design-system#120 ships).

Still open on #367: skill combobox with tags and the count against 30 (step 2); character counters with inline validation, month-picker where it fits, and the sticky Save/Cancel bar (step 3).
