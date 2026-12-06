# #364 Application pipeline board, Move to menu and status timeline (step 1 of 2)

- **Board (wide screens, 1024px and up):** the Cover letters list becomes a kanban board with five columns (Drafting, Submitted, Interviewing, Offer, Closed) and a count in each header. A card can be dragged to another column. The deadline countdown stays on drafting cards. `ui-local/kanban-board.tsx`, `ui-local/use-media-query.ts`.
- **Move to menu (every screen):** each card and each list row has a _Move to_ menu with all eight statuses; it is the keyboard and touch way to change the status. It sends the existing `PUT /api/applications/:id` with the other fields as they are, so the server writes the history row (#229). No new endpoint. A failure shows a toast; success refreshes the list and that application's history.
- **Drop target rule:** dropping on a group sets the group's first status (Drafting, Submitted, Interviewing → First interview, Offer, Closed → Rejected). The menu is for the exact status (Document passed, Second interview, Withdrawn). Dropping on the card's own group does nothing.
- **Timeline:** the status history on the questions page is a vertical timeline with dates (`ui-local/timeline.tsx`), same content as before.
- Phones keep the list for now. Step 2 adds the grouped list with filter chips once lane-3's `grouped-list` (#365, PR #407) is on main, and checks that its counts match the board.

Local fallbacks: `ui-local/kanban-board.tsx`, `ui-local/timeline.tsx` (replace with the design-system versions when sirloinbh/design-system#121 ships), `ui-local/use-media-query.ts` (helper).
