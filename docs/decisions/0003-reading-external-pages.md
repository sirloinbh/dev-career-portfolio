# Decision: reading external web pages on the server (#458)

Status: chosen by the issue (#456, #457); no user choice was open.

## Context

Tailoring a resume (#456) and applying a company theme (#457) both start from a link the owner pastes: a job posting or a company homepage. Fetching an arbitrary address from the server can reach internal services (SSRF), so one guarded reader is shared by both.

## Decision

- `backend/src/web-page.ts` is the only code that fetches a page for the owner; `POST /api/web-page/read` (behind the sign-in, its own limit of 20 reads a minute on top of the API limit) is its only route.
- Only `http` and `https`, no user name or password in the address.
- The host name is resolved first. If any answer is loopback, private, link-local (including the cloud metadata address), CGNAT, multicast, reserved, or an IPv6 form that carries such an IPv4 address (mapped, compatible, NAT64, 6to4), the whole host is refused.
- The connection goes to the address that was checked (a pinned `lookup`), so a second DNS answer cannot redirect it. TLS still validates the certificate against the host name.
- Redirects are followed by hand, at most 5, and every hop is checked again.
- 10 seconds in total; HTML at most 2 MB; each stylesheet at most 1 MB; at most 10 stylesheets; only `text/html` (and XHTML) and `text/css`.
- Text is extracted without a package: scripts, styles, navigation, header, footer and forms are dropped; headings become `#` lines and list items `- ` lines. A page with under 200 characters of text is reported with `needsPastedText: true` (a JavaScript-only site or a block page), and the screens offer pasting the text instead.
- For `kind: homepage` the answer also carries `<meta name="theme-color">` and the linked stylesheets' CSS. A stylesheet that fails is skipped; the page itself does not fail for it.

## Consequences

- No JavaScript is run, so single-page sites need pasted text.
- A site that is only reachable from a private network cannot be read, by design.
- The pinned lookup relies on Node's `http`/`https` `lookup` option; a proxy in front of the server would see the checked address, not the name.
