# #295 Show project repository and website links

- Issue: [#295](https://github.com/sirloinbh/dev-career-portfolio/issues/295)

## Changes — 2026-11-29

- New `projectLinks` helper (`project-data.ts`): "Repository" and "Website", blank links left out.
- Resume: each project entry carries `links`; the preview shows them with `ExternalLink`, the Markdown download writes `**Repository**: <url>`, and the print page writes an `<a>` with `rel="noopener noreferrer"`. Only http/https addresses become links; anything else stays plain escaped text.
- Timeline: project rows show the links with `ExternalLink`.
- Shared page: the two joined plain-text addresses are now links.
- A project without links shows nothing extra. No database or API change.

## Tests

- `resume-document.test.ts`: one link only, Markdown, print page escaping, no links, non-web address.
- `timeline.test.tsx`: both links, one link, no links.
- `share.test.tsx`: Repository link with safe `rel`, missing Website absent.
