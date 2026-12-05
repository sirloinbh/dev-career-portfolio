# #410 Keep resume headings with their content when printing

The print page of the Resume (`resumeHtml`) now sets `break-after: avoid` on the section (`h2`) and entry (`h3`) headings, so a heading is no longer left alone at the bottom of a page. Entries already had `break-inside: avoid`. Covered in `resume-document.test.ts`; no other change.
