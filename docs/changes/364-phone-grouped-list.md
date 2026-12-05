# #364 Phone view: applications grouped by stage with chips (step 2 of 2)

- On a phone (under 1024px) the Cover letters list is grouped under the board's five stage groups (Drafting, Submitted, Interviewing, Offer, Closed) with sticky headings that carry the count, for example "Drafting · 3". It uses lane-3's `ui-local/grouped-list` (#365). A group with no applications is not shown.
- Chips (the managed `ToggleChips`, so no new filter-chip file) show one group; choosing the chosen chip again shows every group. Each chip carries its group's count, including zero.
- The board and the phone list use the same `groupOfStatus`, so their counts per group are the same.
- The search, stage filter and sort of the toolbar still apply first; a sort now orders within each group.
- Card titles are `h3` now (group and column headings are `h2`), so the heading order is page title, group, card.
- The `Application list` name moved to the wrapping group (`role="group"`) because the list is split per group.

Local fallbacks: none new in this step (`grouped-list` is lane-3's; chips are the managed `ToggleChips`).

This finishes #364 together with #413.
