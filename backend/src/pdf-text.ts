import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// Text of a PDF form (#301), read with pdfjs-dist on the server. No OCR: a scanned form has no text layer, so the
// result is empty and the owner pastes the text instead.

/** The most text kept from one form; the database column holds the same number of characters. */
export const maxFormTextChars = 50000;
// A form is a few pages; the cap keeps a crafted file from keeping the server busy.
const maxPages = 30;

export class PdfReadError extends Error {}

/** Reads the text of the first pages, one line per text line, pages separated by a blank line. */
export async function extractPdfText(bytes: Buffer): Promise<string> {
  const task = getDocument({
    // pdfjs takes ownership of the array it is given, so it gets a copy.
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= Math.min(doc.numPages, maxPages); number += 1) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '');
      }
      pages.push(text);
    }
    return normalizeText(pages.join('\n\n'));
  } catch {
    throw new PdfReadError('This PDF could not be read. Paste its text instead.');
  } finally {
    await task.destroy().catch(() => undefined);
  }
}

/** No NUL characters (PostgreSQL refuses them), no trailing spaces, at most one blank line in a row. */
export function normalizeText(text: string): string {
  return Array.from(
    text
      .replaceAll('\u0000', '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  )
    .slice(0, maxFormTextChars)
    .join('');
}
