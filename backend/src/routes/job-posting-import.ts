import type { Express } from 'express';
import type { Pool, PoolClient } from 'pg';
import readXlsxFile from 'read-excel-file/node';
import { z } from 'zod/v4';

import { withTransaction } from '../standard/db.js';
import { checkUpload } from '../standard/files.js';
import { HttpError } from '../standard/http.js';
import { applicationInput, insertApplication } from './applications.js';
import { maxAttachmentBytes, receiveFile } from './attachments.js';
import { type ParsedRow, parseSheet, type SheetRows } from './job-posting-import-parse.js';

// Import the job posting workbook (#445, epic #439): every posting sheet becomes `considering` applications. The same
// route previews (default) or saves (`?commit=true`); a posting link that is already saved, or that appears in two sheets,
// is counted once as a duplicate. A save is one transaction over the valid rows; rows with errors are reported and left out.

const maxRows = 1000;
const maxListed = 100;

export const importQuery = z.object({
  commit: z.enum(['true', 'false'], { error: 'commit must be true or false' }).optional(),
});

const sheetNote = {
  ignored: 'Not a posting sheet',
  unknown: 'The sheet name does not say a company size, so it was skipped',
  'no-header': 'No header row with a company and a posting link was found',
} as const;

type SheetReport = {
  name: string;
  /** The company size of the sheet; `unknown` for the watch list. */
  size: string | null;
  read: boolean;
  note: string | null;
  rows: number;
  importable: number;
  duplicates: number;
  errors: number;
};
type RowProblem = { sheet: string; row: number; company: string; message: string };

type Candidate = { sheet: string; item: ParsedRow; input: z.output<typeof applicationInput> };

const isEmpty = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === 'unknown' ||
  (Array.isArray(value) && value.length === 0);

// A range is one fact in two fields: taking only the missing half from another sheet could make "at least 5, at most 3".
const ranges = [
  { label: 'Experience', min: 'minYears', max: 'maxYears' },
  { label: 'Salary', min: 'salaryMin', max: 'salaryMax' },
] as const;
const rangeKeys: string[] = ranges.flatMap(({ min, max }) => [min, max]);

/**
 * The kept row takes what it lacks from the same posting's row in another sheet (the watch list has few columns).
 * Returns the labels of the ranges that both rows have and that differ; the kept row's own range stays.
 */
function fillGaps(kept: Record<string, unknown>, other: Record<string, unknown>) {
  const differ: string[] = [];
  for (const { label, min, max } of ranges) {
    if (isEmpty(other[min]) && isEmpty(other[max])) continue;
    if (isEmpty(kept[min]) && isEmpty(kept[max])) {
      kept[min] = other[min];
      kept[max] = other[max];
    } else if (
      (kept[min] ?? null) !== (other[min] ?? null) ||
      (kept[max] ?? null) !== (other[max] ?? null)
    ) {
      differ.push(label);
    }
  }
  const noDeadline = kept['deadlineKind'] === 'date' && kept['deadline'] === null;
  for (const [key, value] of Object.entries(other)) {
    if (key === 'status' || key.startsWith('deadline') || rangeKeys.includes(key)) continue;
    if (isEmpty(kept[key]) && !isEmpty(value)) kept[key] = value;
  }
  if (noDeadline) {
    kept['deadlineKind'] = other['deadlineKind'];
    kept['deadline'] = other['deadline'];
    kept['deadlineTime'] = other['deadlineTime'];
  }
  return differ;
}

// The type comes from the bytes (#503). A zip the helper does not see as a workbook is left to the reader to refuse.
const isXlsx = (bytes: Buffer) =>
  checkUpload(bytes, { maxBytes: maxAttachmentBytes, allow: ['xlsx', 'zip'] }).ok;

async function readWorkbook(bytes: Buffer) {
  try {
    const sheets = await readXlsxFile(bytes);
    return sheets.map((item) => ({ sheet: item.sheet, data: item.data }));
  } catch {
    throw new HttpError(400, 'The file is not a readable .xlsx workbook');
  }
}

/** Reads, validates and sorts the rows into importable, duplicate and refused; nothing is written. */
export async function planImport(pool: Pick<Pool, 'query'>, bytes: Buffer) {
  return planSheets(pool, await readWorkbook(bytes));
}

/** The plan for sheets that are already read. */
export async function planSheets(pool: Pick<Pool, 'query'>, workbook: SheetRows[]) {
  const reports: SheetReport[] = [];
  const errors: RowProblem[] = [];
  const duplicates: RowProblem[] = [];
  const warnings: RowProblem[] = [];
  const candidates: Candidate[] = [];
  const byUrl = new Map<string, Candidate>();

  for (const raw of workbook) {
    const parsed = parseSheet(raw);
    if (parsed.state !== 'read') {
      reports.push({
        name: raw.sheet,
        size: null,
        read: false,
        note: sheetNote[parsed.state],
        rows: 0,
        importable: 0,
        duplicates: 0,
        errors: 0,
      });
      continue;
    }
    const report: SheetReport = {
      name: raw.sheet,
      size: parsed.size,
      read: true,
      note: null,
      rows: parsed.rows.length,
      importable: 0,
      duplicates: 0,
      errors: 0,
    };
    reports.push(report);
    for (const item of parsed.rows) {
      const company = String(item.input['companyName'] ?? '');
      const checked = applicationInput.safeParse({ ...item.input, status: 'considering' });
      if (!checked.success) {
        report.errors += 1;
        errors.push({
          sheet: raw.sheet,
          row: item.row,
          company,
          message: checked.error.issues[0]?.message ?? 'The row is not valid',
        });
        continue;
      }
      for (const message of item.warnings) {
        warnings.push({ sheet: raw.sheet, row: item.row, company, message });
      }
      const url = checked.data.postingUrl;
      const earlier = url ? byUrl.get(url) : undefined;
      if (earlier) {
        // Checked again after the merge, so a row the database would refuse never reaches the save, where it would undo
        // every other row.
        const merged = { ...earlier.input };
        const differ = fillGaps(merged, checked.data);
        const recheck = applicationInput.safeParse(merged);
        if (!recheck.success) {
          report.errors += 1;
          errors.push({
            sheet: raw.sheet,
            row: item.row,
            company,
            message: `Could not be combined with sheet "${earlier.sheet}": ${recheck.error.issues[0]?.message ?? 'the rows do not fit'}`,
          });
          continue;
        }
        earlier.input = recheck.data;
        for (const label of differ) {
          warnings.push({
            sheet: raw.sheet,
            row: item.row,
            company,
            message: `${label} differs from sheet "${earlier.sheet}"; the range of "${earlier.sheet}" was kept`,
          });
        }
        // The same posting in a second sheet: kept once. It may carry what the first sheet lacked (the watch kind from
        // the watch list, the size from a size sheet).
        report.duplicates += 1;
        duplicates.push({
          sheet: raw.sheet,
          row: item.row,
          company,
          message: `Also in sheet "${earlier.sheet}"`,
        });
        continue;
      }
      const candidate = { sheet: raw.sheet, item, input: checked.data };
      if (url) byUrl.set(url, candidate);
      candidates.push(candidate);
      report.importable += 1;
    }
  }

  // Links that are already saved.
  const urls = [...byUrl.keys()];
  const saved = urls.length
    ? await pool.query<{ posting_url: string }>(
        'SELECT posting_url FROM applications WHERE posting_url = ANY($1::text[])',
        [urls],
      )
    : { rows: [] };
  const savedUrls = new Set(saved.rows.map((row) => row.posting_url));
  const fresh = candidates.filter((candidate) => {
    if (!candidate.input.postingUrl || !savedUrls.has(candidate.input.postingUrl)) return true;
    const report = reports.find((item) => item.name === candidate.sheet);
    if (report) {
      report.importable -= 1;
      report.duplicates += 1;
    }
    duplicates.push({
      sheet: candidate.sheet,
      row: candidate.item.row,
      company: candidate.input.companyName,
      message: 'Already saved',
    });
    return false;
  });
  if (fresh.length > maxRows) {
    throw new HttpError(400, `The file has more than ${String(maxRows)} postings to import`);
  }
  return { reports, errors, duplicates, warnings, fresh };
}

export function registerJobPostingImportRoutes(app: Express, pool: Pool) {
  app.post('/api/job-posting-import', receiveFile, async (req, res) => {
    const { commit } = importQuery.parse(req.query);
    const file = req.file;
    if (!file || file.size === 0) throw new HttpError(400, 'Choose a file to upload');
    if (!isXlsx(file.buffer)) throw new HttpError(400, 'The file must be an .xlsx workbook');
    const plan = await planImport(pool, file.buffer);
    let imported = 0;
    // Valid rows are saved in one transaction (all or none); rows with errors are reported and left out.
    if (commit === 'true') {
      await withTransaction<void, PoolClient>(pool, async (client) => {
        for (const candidate of plan.fresh) {
          await insertApplication(client, candidate.input);
          imported += 1;
        }
      });
    }
    res.json({
      committed: commit === 'true',
      imported,
      sheets: plan.reports,
      totals: {
        importable: plan.fresh.length,
        duplicates: plan.duplicates.length,
        errors: plan.errors.length,
        warnings: plan.warnings.length,
      },
      errors: plan.errors.slice(0, maxListed),
      duplicates: plan.duplicates.slice(0, maxListed),
      warnings: plan.warnings.slice(0, maxListed),
    });
  });
}
