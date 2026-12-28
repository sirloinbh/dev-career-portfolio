// Scans for remote pages and style sheets (#515). A pattern such as `<[^>]*>` or `<!--[\s\S]*?-->` reads the rest of
// the text again from every opening mark that is never closed, so on a 2 MB page it blocks the process for minutes.
// These helpers look for a closing mark once and stop when none is left.

/**
 * The text split after its last `end` character. A pattern that must end in `end` cannot match in the second part, and
 * in the first part it always finds one.
 */
export function closedPart(text: string, end: '>' | ')'): [closed: string, rest: string] {
  const cut = text.lastIndexOf(end) + 1;
  return [text.slice(0, cut), text.slice(cut)];
}

export type Span = { start: number; bodyStart: number; bodyEnd: number; end: number };

/** Each `opening … closing` stretch, such as a comment. An opening mark that is never closed ends the search. */
export function* markedSpans(text: string, opening: string, closing: string): Generator<Span> {
  let start = text.indexOf(opening);
  while (start >= 0) {
    const bodyStart = start + opening.length;
    const bodyEnd = text.indexOf(closing, bodyStart);
    if (bodyEnd < 0) return;
    const end = bodyEnd + closing.length;
    yield { start, bodyStart, bodyEnd, end };
    start = text.indexOf(opening, end);
  }
}

/** Each `<tag …>…</tag>` block of a page. */
export function* tagBlocks(html: string, tag: string): Generator<Span> {
  const opening = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  const closing = new RegExp(`</${tag}\\s*>`, 'gi');
  const [text] = closedPart(html, '>');
  for (let found = opening.exec(text); found; found = opening.exec(text)) {
    const bodyStart = opening.lastIndex;
    closing.lastIndex = bodyStart;
    const close = closing.exec(text);
    if (!close) return;
    yield { start: found.index, bodyStart, bodyEnd: close.index, end: closing.lastIndex };
    opening.lastIndex = closing.lastIndex;
  }
}

/** The text with each span replaced by `fill`. */
export function withoutSpans(text: string, spans: Iterable<Span>, fill: string): string {
  const parts: string[] = [];
  let from = 0;
  for (const { start, end } of spans) {
    parts.push(text.slice(from, start), fill);
    from = end;
  }
  parts.push(text.slice(from));
  return parts.join('');
}
