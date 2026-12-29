# #527 Keep the AI draft when an uploaded form is linked or saved

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/527>

## Purpose

The form card's React key included `updatedAt`. Choosing an application or saving the form text rebuilt the card, which threw away an unsaved AI draft and stopped a running stream.

## Changes

- The card is keyed by the form's id only.
- The text box takes over new stored text when nobody has edited the box. After a save it shows the text the server stored.
- The text box is read-only while its text is being saved.

## Verification

- `application-form-upload.test.tsx`: linking and saving keep an edited, unsaved draft; linking does not stop a running draft; the box shows the stored text after a save.
