# Use the shared upload helper (#503)

## What changed

- Attachments, application forms and the job posting workbook are checked by content with `checkUpload`. The accepted types and the 5 MB limit are unchanged.
- Uploaded file names are cleaned with `cleanFileName`: characters such as quotes, `&` and `;` are dropped, the extension is lowercased, and a name is at most 100 characters (was 200). Stored names are not changed.
- The app writes no CSV.

## Tests

`backend/test/attachments.test.ts`: the name rules, on the helper and through an upload.
