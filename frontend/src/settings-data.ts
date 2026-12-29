// Settings (#222): reading an export file and naming the download. The screen is in settings.tsx; the
// file format is in docs/data-format.md.

export type ExportSummary = {
  exportedAt: string;
  /** Rows per table, in the file's own order. */
  counts: [table: string, rows: number][];
  total: number;
};

/**
 * What the file says it holds, or null when it does not look like an export. Only a quick look so the
 * confirmation can say how much will be replaced; the server checks the whole file before it changes anything.
 */
export function summarizeExport(file: unknown): ExportSummary | null {
  if (typeof file !== 'object' || file === null) return null;
  const { format, exportedAt, tables } = file as Record<string, unknown>;
  if (format !== 'dev-career-portfolio-export') return null;
  if (typeof exportedAt !== 'string') return null;
  if (typeof tables !== 'object' || tables === null || Array.isArray(tables)) return null;
  const counts: ExportSummary['counts'] = [];
  for (const [table, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows)) return null;
    counts.push([table, rows.length]);
  }
  return { exportedAt, counts, total: counts.reduce((sum, [, rows]) => sum + rows, 0) };
}

/** "dev-career-portfolio-2026-11-27.json" */
export const exportFileName = (today: string) => `dev-career-portfolio-${today}.json`;

/** "records" or "record", for a count. */
export const recordsText = (count: number) =>
  `${String(count)} ${count === 1 ? 'record' : 'records'}`;

/** The largest file the import accepts: the body limit of `POST /api/data/import` (100 MB). */
export const importLimitBytes = 100 * 1024 * 1024;

// A backup with many files is large, so it gets far longer than the 30 s of a normal request.
const exportTimeoutMs = 15 * 60_000;

/**
 * Downloads the export as the server wrote it (#541). It is kept as a Blob and not parsed: a file-heavy backup is up
 * to about 7 MB of text per file. Rejects when the download was cut off, so half a backup is never saved as a whole one.
 */
export async function fetchExport(): Promise<Blob> {
  let response: Response;
  let file: Blob;
  try {
    response = await fetch('/api/data/export', { signal: AbortSignal.timeout(exportTimeoutMs) });
    file = await response.blob();
  } catch {
    throw new Error('The export was cut off or the server cannot be reached. Try again.');
  }
  if (response.status === 401) throw new Error('Your session has ended. Reload the page.');
  if (!response.ok) throw new Error('Could not export the data');
  // The document closes `tables` (or `level`) and itself last.
  if (!(await file.slice(-2).text()).endsWith('}}'))
    throw new Error('The export was cut off. Try again.');
  return file;
}

/** Gives a file to the browser to save. */
export function downloadFile(file: Blob, fileName: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
