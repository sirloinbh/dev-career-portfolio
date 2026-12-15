import { useRef, useState } from 'react';

import { applicationList } from './application-data';
import { formatSize } from './attachment-data';
import { Button } from './components/ui/button';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import {
  importPostings,
  type ImportProblem,
  type ImportReport,
  importSizeLabels,
  maxWorkbookBytes,
} from './job-posting-import-data';
import { UploadIcon } from './lib/icons';
import { errorText } from './lib/use-notice';
import { useRefreshList } from './list-query';

// The job posting import (#445): choose the workbook, check what it holds, then import the valid rows as postings that
// are being considered. A posting that is already saved, or is in two sheets, is counted once as a duplicate.

type Message = { kind: 'status' | 'error'; text: string };

function Problems({
  title,
  items,
  total,
}: {
  title: string;
  items: ImportProblem[];
  total: number;
}) {
  if (total === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-body-sm font-semibold">{`${title} (${String(total)})`}</h2>
      <ul className="flex flex-col gap-1 text-body-sm">
        {items.map((item) => (
          <li key={`${item.sheet}-${String(item.row)}-${item.message}`} className="wrap-anywhere">
            {`${item.sheet}, row ${String(item.row)}${item.company ? `, ${item.company}` : ''}: ${item.message}`}
          </li>
        ))}
      </ul>
      {total > items.length ? (
        <p className="text-caption text-muted-foreground">{`${String(total - items.length)} more not shown`}</p>
      ) : null}
    </section>
  );
}

export function JobPostingImportScreen() {
  const refresh = useRefreshList(applicationList.path);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | undefined>();
  const [report, setReport] = useState<ImportReport | undefined>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | undefined>();

  const choose = (chosen: File | undefined) => {
    setReport(undefined);
    setMessage(undefined);
    if (chosen && chosen.size > maxWorkbookBytes) {
      setFile(undefined);
      setMessage({ kind: 'error', text: 'File must be at most 5 MB' });
      return;
    }
    setFile(chosen);
  };

  async function run(commit: boolean) {
    if (!file) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await importPostings(file, commit);
      setReport(result);
      if (commit) {
        await refresh();
        setMessage({
          kind: 'status',
          text: `Imported ${String(result.imported)} ${result.imported === 1 ? 'posting' : 'postings'}.`,
        });
      }
    } catch (error) {
      setMessage({ kind: 'error', text: errorText(error) });
    } finally {
      setBusy(false);
    }
  }

  const importable = report && !report.committed ? report.totals.importable : 0;

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Import postings" />
      <Notice notice={message} />
      <div className="flex flex-col gap-4 rounded-xl border p-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="posting-file">Workbook (.xlsx)</Label>
          <input
            ref={input}
            id="posting-file"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="text-body-sm"
            onChange={(event) => choose(event.target.files?.[0])}
          />
          {file ? (
            <span className="text-caption text-muted-foreground">{`${file.name}, ${formatSize(file.size)}`}</span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={!file || busy} onClick={() => void run(false)}>
            <UploadIcon aria-hidden />
            Check file
          </Button>
          {importable > 0 ? (
            <Button type="button" disabled={busy} onClick={() => void run(true)}>
              {`Import ${String(importable)} ${importable === 1 ? 'posting' : 'postings'}`}
            </Button>
          ) : null}
        </div>
      </div>
      {report ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-body-sm">
            {report.committed
              ? `Imported ${String(report.imported)}. `
              : `${String(report.totals.importable)} to import. `}
            {`${String(report.totals.duplicates)} duplicates, ${String(report.totals.errors)} with errors.`}
          </p>
          <ul aria-label="Sheets" className="flex flex-col gap-2">
            {report.sheets.map((sheet) => (
              <li key={sheet.name} className="flex flex-col gap-1 rounded-xl border p-3">
                <span className="text-body-sm font-semibold wrap-anywhere">{sheet.name}</span>
                {sheet.read ? (
                  <span className="text-caption text-muted-foreground">
                    {`${importSizeLabels[sheet.size ?? 'unknown'] ?? ''}: ${String(sheet.rows)} rows, ${String(sheet.importable)} to import, ${String(sheet.duplicates)} duplicates, ${String(sheet.errors)} errors`}
                  </span>
                ) : (
                  <span className="text-caption text-muted-foreground">{`Skipped: ${sheet.note ?? ''}`}</span>
                )}
              </li>
            ))}
          </ul>
          <Problems title="Rows with errors" items={report.errors} total={report.totals.errors} />
          <Problems title="Duplicates" items={report.duplicates} total={report.totals.duplicates} />
          <Problems title="Warnings" items={report.warnings} total={report.totals.warnings} />
        </div>
      ) : null}
    </section>
  );
}
