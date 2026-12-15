import { useMemo, useState } from 'react';
import { useParams } from 'react-router';

import { applicationList } from './application-data';
import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { invalidAddressText, isValidId } from './entity-id';
import { type Home, homePath } from './home-data';
import { apiKey, useApiQuery } from './lib/query';
import { useListQuery } from './list-query';
import { projectList } from './project-data';
import { diffCounts, diffLines, type DiffRow, diffRows } from './tailor-diff';
import { markdownPrintHtml } from './tailor-print';
import { CoverageReport } from './tailor-resume';
import { type ResumeVariant, variantsPath } from './tailor-resume-data';

// Review one tailored resume next to the base resume (#461): what changed line by line, the coverage report with the
// not-covered items first, and the print page (Save as PDF). Nothing is edited here.

function Row({ row }: { row: DiffRow }) {
  if (row.kind === 'same') {
    return (
      <li className="px-3 py-1 text-body-sm wrap-anywhere whitespace-pre-wrap md:col-span-2">
        {row.text}
      </li>
    );
  }
  return (
    <li className="grid md:col-span-2 md:grid-cols-2">
      {row.left === null ? (
        <span aria-hidden className="hidden md:block" />
      ) : (
        <del className="border-l-4 border-destructive bg-destructive/10 px-3 py-1 text-body-sm wrap-anywhere whitespace-pre-wrap no-underline">
          <span className="sr-only">Removed: </span>
          <span aria-hidden className="mr-2 font-semibold">
            −
          </span>
          {row.left}
        </del>
      )}
      {row.right === null ? (
        <span aria-hidden className="hidden md:block" />
      ) : (
        <ins className="border-l-4 border-success bg-success/10 px-3 py-1 text-body-sm wrap-anywhere whitespace-pre-wrap no-underline">
          <span className="sr-only">Added: </span>
          <span aria-hidden className="mr-2 font-semibold">
            +
          </span>
          {row.right}
        </ins>
      )}
    </li>
  );
}

export function TailorReviewScreen() {
  const { id = '', variantId = '' } = useParams();
  const valid = isValidId(id) && isValidId(variantId);
  const variants = useApiQuery<{ variants: ResumeVariant[] }>(
    apiKey(variantsPath(id)),
    variantsPath(id),
    {
      enabled: valid,
    },
  );
  const home = useApiQuery<Home>(apiKey(homePath), homePath, { enabled: valid });
  const { rows: applications } = useListQuery(applicationList);
  const { rows: projects } = useListQuery(projectList);
  const application = applications?.find((item) => String(item.id) === id);
  const [note, setNote] = useState('');

  const list = variants.data?.variants ?? [];
  const index = list.findIndex((variant) => String(variant.id) === variantId);
  const variant = index >= 0 ? list[index] : undefined;
  const base = home.data?.resume ?? '';
  const ops = useMemo(() => (variant ? diffLines(base, variant.body) : []), [base, variant]);
  const rows = useMemo(() => diffRows(ops), [ops]);
  const counts = diffCounts(ops);
  const loading = valid && (variants.isPending || home.isPending);
  const missing = valid && variants.data !== undefined && !variant;

  const print = () => {
    if (!variant) return;
    // A new window holds the print page, so the menu and buttons never reach the paper.
    const win = window.open('', '_blank');
    if (!win) {
      setNote('The browser blocked the print window. Allow pop-ups for this site and try again.');
      return;
    }
    setNote('');
    win.document.write(
      markdownPrintHtml(
        variant.body,
        application?.companyName ? `${application.companyName} resume` : 'Resume',
      ),
    );
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <section aria-labelledby="page-title" aria-busy={loading} className="flex flex-col gap-6">
      <PageHeader
        backTo={{ to: `/applications/${id}/tailor/resume`, label: 'Tailored resume' }}
        title={
          application?.companyName
            ? `Review ${application.companyName} resume`
            : 'Review tailored resume'
        }
      />
      {!valid ? <Notice notice={{ kind: 'error', text: invalidAddressText }} /> : null}
      {loading ? <SkeletonList rows={3} /> : null}
      {valid && (variants.isError || home.isError) ? (
        <Notice notice={{ kind: 'error', text: 'Could not load the resume versions.' }} />
      ) : null}
      {missing ? (
        <Notice notice={{ kind: 'error', text: 'Version not found. It may already be deleted.' }} />
      ) : null}
      <Notice notice={note ? { kind: 'error', text: note } : undefined} />
      {variant ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-sm font-medium">
              Version {list.length - index} · {counts.added} added, {counts.removed} removed,{' '}
              {counts.same} unchanged
            </p>
            <Button variant="outline" onClick={print}>
              Print or save as PDF
            </Button>
          </div>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            {/* On a phone the coverage report comes first: the not-covered items are what to read before the lines. */}
            <div className="order-last flex flex-col gap-2 lg:order-first">
              <h2 className="text-body font-semibold">Changes</h2>
              {base.trim() === '' ? (
                <p className="text-body-sm text-muted-foreground">
                  The Home resume is empty, so every line is new.
                </p>
              ) : null}
              <div
                className="hidden grid-cols-2 gap-0 text-caption font-medium text-muted-foreground md:grid"
                aria-hidden
              >
                <span className="px-3">Home resume</span>
                <span className="px-3">This version</span>
              </div>
              {rows.length === 0 ? (
                <p className="text-body-sm text-muted-foreground">Nothing to compare</p>
              ) : (
                <ol aria-label="Changes" className="grid divide-y rounded-xl border md:grid-cols-2">
                  {rows.map((row, at) => (
                    <Row key={at} row={row} />
                  ))}
                </ol>
              )}
            </div>
            <div className="order-first lg:order-last">
              <CoverageReport
                coverage={variant.coverage}
                projectName={(projectId) => projects?.find((p) => p.id === projectId)?.name}
              />
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
