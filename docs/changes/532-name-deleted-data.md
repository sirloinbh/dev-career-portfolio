# #532 Name everything an application delete removes

Issue: <https://github.com/sirloinbh/dev-career-portfolio/issues/532>

## Purpose

The delete dialog mentioned only cover letter questions, so an application with interview notes and resume versions could look empty right before a permanent delete.

## Changes

- `GET /api/applications/:id/delete-summary` answers how many questions, interviews, tailored resume versions and project highlights an application has, and whether requirements were saved.
- The dialog, on Cover letters and on Postings, names each kind that exists with its count, and always the status history. When the counts cannot be read it names every kind.
- A second line suggests Rejected or Withdrawn to keep the record. It is left out when the application already has one of those stages.

## Decisions

- One endpoint instead of five list requests when the dialog opens.
- Uploaded forms and company themes only lose their link to the application, so the dialog does not list them.

## Verification

- `application-form.test.tsx` covers the full list, one interview only, unreadable counts and the missing advice line.
- The integration test in `applications.integration.test.ts` counts real rows. It also lists the tables that are deleted with an application, so it fails when a new one is added and not named here. It needs a database, so it runs in CI only.
