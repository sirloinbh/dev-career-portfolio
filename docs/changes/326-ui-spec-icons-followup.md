# Apply the shared icon map, part 2 (#326)

The files that open PRs #320, #322 and #325 touched are merged, so their icons now come from the shared map (`frontend/src/lib/icons.ts`).

| File                                            | Change                                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ai-draft-panel.tsx`, `resume-draft-editor.tsx` | `RotateCcw` -> `RetryIcon`, `Sparkles` -> `AssistantIcon`, `Undo2` -> `BackIcon` (editor only); `Square` stays on lucide |
| `application-form-upload.tsx`                   | `Download`, `Trash2`, `Upload` -> `DownloadIcon`, `DeleteIcon`, `UploadIcon`; `FileText` stays                           |
| `certification-import.tsx`                      | `Download` -> `DownloadIcon`                                                                                             |
| `resume.tsx`                                    | `Download` -> `DownloadIcon`; `Printer` stays                                                                            |
| `certifications.tsx`                            | `Pencil`, `Trash2` -> `EditIcon`, `DeleteIcon`; `Award` stays                                                            |

- Only icon imports and icon tags changed; the same lucide icons render (`Undo2`, `Sparkles` and `RotateCcw` keep their shapes through the map).
- **Still to do after #293** (waiting for the design-system tag): `app.tsx` (nav), `careers.tsx`, `educations.tsx`, `projects.tsx`, `skills.tsx`. `sign-in.tsx` is managed (project-standards#1249). #326 stays open until then.
- Icon import check with the temporary local config (outside the repo): reports only the files above.
- Browser check (mock API, Vite): the Resume page at 390x844 and 1440x900 shows the same download, upload and print icons through the map, with no horizontal scroll.
