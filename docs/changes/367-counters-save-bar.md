# #367 Character counters and a sticky Save bar on the profile forms (step 3 of 3)

- The long text areas (career duties and achievements, project summary and contributions, education notes) use the managed `Textarea` with `limit`: a live `n/limit` counter, and past the limit it says "N over the limit" and sets `aria-invalid`. Typing is no longer cut off at the limit (the old `maxLength` dropped pasted text silently); the server still refuses over-long text and its message shows under the field.
- `actions()` in `form-state.tsx` takes `sticky`. The career, project and education forms pass it, so Save and Cancel sit in `StickyActionBar` (`frontend/src/ui-local/sticky-action-bar.tsx`) that stays at the bottom of the screen on a long form and keeps clear of the home indicator. The other forms are unchanged.
  On a phone the bar sticks above the bottom tab bar (3.5rem plus the home-indicator inset), on a wide screen at the bottom edge.
- Month-picker: none of these three forms has a field that needs only month precision (all dates are full days), so nothing uses it. No local month-picker was written.
- inline-validation: the server's messages already show under each field (`errorFor`); the counter adds the over-limit state before saving.

Local fallback: `ui-local/sticky-action-bar.tsx` (replace with the design-system version when sirloinbh/design-system#120 ships).

This finishes #367 together with #397 (date range) and #400 (skill tags).
