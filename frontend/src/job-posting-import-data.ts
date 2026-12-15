import { requestForm } from './lib/api';

// Import of the job posting workbook (#445): the file goes to the server, which reads every posting sheet. The first
// call only previews; the second (commit) saves the valid rows. The screen is in job-posting-import.tsx.

type ImportSheet = {
  name: string;
  size: string | null;
  read: boolean;
  note: string | null;
  rows: number;
  importable: number;
  duplicates: number;
  errors: number;
};

export type ImportProblem = { sheet: string; row: number; company: string; message: string };

export type ImportReport = {
  committed: boolean;
  imported: number;
  sheets: ImportSheet[];
  totals: { importable: number; duplicates: number; errors: number; warnings: number };
  errors: ImportProblem[];
  duplicates: ImportProblem[];
  warnings: ImportProblem[];
};

export const importSizeLabels: Record<string, string> = {
  unknown: 'Watch list',
  large: 'Large company',
  mid_sized: 'Mid-sized company',
  small: 'Small company or startup',
};

export const maxWorkbookBytes = 5 * 1024 * 1024;

export const importPostings = (file: File, commit: boolean) => {
  const form = new FormData();
  form.append('file', file);
  return requestForm<ImportReport>(`/api/job-posting-import?commit=${String(commit)}`, form);
};
