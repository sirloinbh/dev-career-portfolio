# Apply the shared icon map, part 3 (#326)

The last files wait for #293 (PR #335) is merged, so the whole app now takes covered icons from the shared map (`frontend/src/lib/icons.ts`).

| File                                            | Change                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `app.tsx`                                       | Menu icons: `LayoutDashboard` -> `DashboardIcon`, `Settings2` -> `SettingsIcon` |
| `careers.tsx`, `educations.tsx`, `projects.tsx` | `Pencil`, `Trash2` -> `EditIcon`, `DeleteIcon`                                  |
| `skills.tsx`                                    | `Pencil`, `Trash2`, `Wrench` -> `EditIcon`, `DeleteIcon`, `SettingsIcon`        |

- Only icon imports and icon tags changed (the diff was filtered to confirm it); the same lucide icons render.
- The managed `sign-in.tsx` already uses `SignOutIcon` through the standards sync (#330).
- Icon import check (`iconImportConfig()` with a temporary local config, outside the repo) over `frontend/src`: no findings. This closes #326.
- Browser check (mock API, Vite): the Skills page at 1440x900 and 390x844 shows the same menu icons (dashboard, settings) as before, no horizontal scroll.
