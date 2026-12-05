# #401 Dashboard donut: stack on a phone and drop the repeated title

Found in the real-browser check of the Dashboard (390x844 and 1440x900) after #366:

- At 390 px the donut sat beside its table, squeezing the table so row labels wrapped. The donut now stacks above the table below the `sm` width.
- The card heading, the figure caption and the table caption all said "Applications by status". The figure is now named "Applications per status" and the table caption is read by screen readers only.

No horizontal overflow at either size; KPI cards are one column at 390 px and three at 1440 px; the skills bars and the Top skills switch work.
