# #418 Items / Preview switch on the Resume page on a phone

Below the `lg` width the Resume page showed every checklist and then the preview in one column, so the preview and the Download/Print buttons were about seven screens below the checkboxes. A segmented control (Items / Preview) now shows one panel at a time there, so the checkboxes and the preview are two taps apart. From `lg` up the two-column layout is unchanged and the switch is hidden.

Why this option: a sticky jump link would still leave the page long and need scroll-position handling; a switch needs only one state value and no new component (the shared `SegmentedControl` is used). The choice is kept in state, so going back to Items keeps every check.

Browser check (mock API + Vite): 390x844 shows Items first; tapping Preview shows the preview with the Download and Print buttons and hides the checklists, no horizontal overflow. 1440x900 shows both columns (checklists 320 px, preview 744 px) and no switch.
