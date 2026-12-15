# Generate a resume variant tailored to a posting with a coverage report (#460)

| File                                                      | Change                                                                                                                                                            |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/035_application_resume_variants.sql` | `application_resume_variants`: several versions per application; the coverage report is JSON text (the export takes flat values)                                  |
| `backend/src/routes/tailor-variants.ts`                   | List (newest first), create, replace, delete; a coverage item with an unknown project, or a not-covered item with a project or line, is refused                   |
| `backend/src/routes/data.ts`, `docs/data-format.md`       | Table in `dataTables`; optional in an import                                                                                                                      |
| `frontend/src/tailor-resume.tsx`, `tailor-resume-data.ts` | Screen `/applications/:id/tailor/resume`: streams through `/api/ai-draft`, Stop and Write again, coverage report (not covered first), edit, save as a new version |
| `frontend/src/tailor.tsx`, `app.tsx`, `pages.tsx`         | Route and a "Tailored resume" button on the requirements screen                                                                                                   |
| Tests                                                     | `tailor-variants.test.ts`, `tailor-variants.integration.test.ts`, `tailor-resume.test.tsx`, data-transfer tests updated                                           |

The base is the Home resume (`app_settings`), which these routes never write. The prompt forbids inventing facts; the AI reads careers, projects, skills, education and certifications through the existing read tools.
