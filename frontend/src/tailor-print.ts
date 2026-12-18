import { safeWebUrl } from './components/external-link/web-link';
import { type Block, type Inline, parseBlocks } from './components/markdown/parse';

// The print page of a tailored resume (#461): Markdown turned into a complete HTML page for the browser's print dialog
// ("Save as PDF"). Like resumeHtml (#410) it escapes every typed text, sets A4 with 18 mm margins, and keeps each
// heading with the content after it.

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

function inline(nodes: readonly Inline[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.text);
        case 'break':
          return '<br>';
        case 'strong':
          return `<strong>${inline(node.children)}</strong>`;
        case 'em':
          return `<em>${inline(node.children)}</em>`;
        case 'code':
          return `<code>${escapeHtml(node.text)}</code>`;
        case 'link': {
          const safe = safeWebUrl(node.href);
          return safe
            ? `<a href="${escapeHtml(safe)}" rel="noopener noreferrer">${inline(node.children)}</a>`
            : inline(node.children);
        }
      }
    })
    .join('');
}

function block(node: Block): string {
  switch (node.type) {
    case 'heading':
      return `<h${String(node.level)}>${inline(node.children)}</h${String(node.level)}>`;
    case 'paragraph':
      return `<p>${inline(node.children)}</p>`;
    case 'quote':
      return `<blockquote>${node.children.map(block).join('\n')}</blockquote>`;
    case 'list': {
      const tag = node.ordered ? 'ol' : 'ul';
      return `<${tag}>\n${node.items.map((item) => `<li>${inline(item)}</li>`).join('\n')}\n</${tag}>`;
    }
    case 'code':
      return `<pre>${escapeHtml(node.text)}</pre>`;
    case 'rule':
      return '<hr>';
  }
}

export function markdownPrintHtml(markdown: string, title = 'Resume'): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
@page { size: A4; margin: 18mm; }
body { font: 10.5pt/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 0; }
h1 { font-size: 20pt; margin: 0 0 8pt; break-after: avoid; }
h2 { font-size: 13pt; margin: 16pt 0 6pt; padding-bottom: 3pt; border-bottom: 1px solid #999; break-after: avoid; }
h3 { font-size: 11pt; margin: 10pt 0 2pt; break-after: avoid; }
h4 { font-size: 10.5pt; margin: 8pt 0 2pt; break-after: avoid; }
p { margin: 2pt 0; orphans: 3; widows: 3; overflow-wrap: anywhere; }
ul, ol { margin: 2pt 0; padding-left: 18pt; }
li { break-inside: avoid; overflow-wrap: anywhere; }
blockquote, pre { break-inside: avoid; margin: 4pt 0; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
a { color: inherit; }
</style>
</head>
<body>
${parseBlocks(markdown).map(block).join('\n')}
</body>
</html>
`;
}
