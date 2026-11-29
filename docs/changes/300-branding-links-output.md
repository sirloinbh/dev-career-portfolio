# Show branding links on the resume and the shared portfolio page (#300)

The owner's branding links (#298, #299) now appear in the resume and on the read-only shared page.

| File                                                         | Change                                                                                                                                                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/resume-document.ts`, `frontend/src/resume.tsx` | A "Links" section (`brandingLinks`) with the same per-item checkboxes and All/None buttons as the other sections. It is built into the preview, Markdown (`**GitHub**: <url>`) and the print page; unchecked links are left out |
| `backend/src/routes/share.ts`                                | `brandingLinks` is a fifth kind a share link can name (ids). The public answer returns only `id`, `platform`, `label`, `url`, in the owner's order, and `[]` for a link made before this change                                 |
| `frontend/src/share-data.ts`, `frontend/src/share.tsx`       | The share screen lists the links as a "Links" group to pick from                                                                                                                                                                |
| `frontend/src/share-page.tsx`                                | The shared page shows a "Links" section only when links were shared                                                                                                                                                             |
| Tests                                                        | Resume document (data, Markdown, HTML), resume screen (checked, unchecked, download), share API (chosen only, old links), DB test for order and privacy, share screen and public page                                           |

- Choice: sharing reuses the existing per-kind id list instead of one on/off flag, so the owner picks exactly which links go public, like the other kinds. Old share links keep working and share no links.
- `frontend/src/share.tsx` is not in the lane's owned list, but the picker has to live there; the edit only adds the new kind.
- Browser check (mock API, Vite): the resume page at 390x844 and 1440x900 shows the Links checkbox group and preview section with no horizontal scroll; the shared page at 390x844 shows one Links section with no horizontal scroll.
