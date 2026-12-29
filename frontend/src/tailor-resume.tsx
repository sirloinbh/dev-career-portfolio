import { useQueryClient } from '@tanstack/react-query';
import { Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';

import { defaultDraftStream, DraftError, type DraftStream } from './ai-draft';
import { applicationList } from './application-data';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { Textarea } from './components/ui/textarea';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { DraftStatus } from './draft-status';
import { invalidAddressText, isValidId } from './entity-id';
import type { Home } from './home-data';
import { homePath } from './home-data';
import { serviceToday } from './lib/format';
import { AssistantIcon, DeleteIcon, EditIcon, RetryIcon, SaveIcon } from './lib/icons';
import { apiKey, useApiQuery } from './lib/query';
import { useNotice } from './lib/use-notice';
import { useListQuery } from './list-query';
import { projectList } from './project-data';
import { type TailoringAnswer, tailoringPath } from './tailor-data';
import {
  buildVariantPrompt,
  cleanCoverage,
  coverageCounts,
  type CoverageItem,
  coverageOrder,
  coverageStatusLabels,
  type ResumeVariant,
  splitVariant,
  variantApi,
  type VariantDraft,
  variantsPath,
} from './tailor-resume-data';
import { ContextPills } from './ui-local/context-pills';
import { StreamingText } from './ui-local/streaming-text';
import { ThinkingIndicator } from './ui-local/thinking-indicator';

// The tailored resume of one application (#460): the AI rewrites the Home resume for the saved requirements and streams
// it, with a coverage report. The owner edits the text and saves it as a new version; the Home resume is never changed.

const toolData: Record<string, string> = {
  list_careers: 'Careers',
  list_educations: 'Education',
  list_projects: 'Projects',
  list_certifications: 'Certifications',
  list_skills: 'Skills',
};

type Status = 'idle' | 'running' | 'done' | 'failed';

export function CoverageReport({
  coverage,
  projectName,
}: {
  coverage: CoverageItem[];
  projectName: (id: number) => string | undefined;
}) {
  if (coverage.length === 0) {
    return <p className="text-body-sm text-muted-foreground">No coverage report</p>;
  }
  const counts = coverageCounts(coverage);
  const sorted = [...coverage].sort((a, b) => coverageOrder[a.status] - coverageOrder[b.status]);
  return (
    <section aria-label="Coverage report" className="flex flex-col gap-2">
      <p className="text-body-sm font-medium">
        {counts.covered} covered, {counts.partly} partly, {counts.not} not covered
      </p>
      <ul className="flex flex-col divide-y rounded-xl border">
        {sorted.map((entry, index) => (
          <li key={`${String(index)}-${entry.item}`} className="flex flex-col gap-1 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  entry.status === 'not'
                    ? 'destructive'
                    : entry.status === 'partly'
                      ? 'secondary'
                      : 'default'
                }
                // The destructive badge's own text colour is too faint on its red; white reads in both themes.
                className={entry.status === 'not' ? 'text-white' : undefined}
              >
                {coverageStatusLabels[entry.status]}
              </Badge>
              <span className="text-caption text-muted-foreground">
                {entry.list === 'requirements' ? 'Requirement' : 'Preferred'}
              </span>
            </div>
            <p className="text-body-sm wrap-anywhere">{entry.item}</p>
            {entry.evidence ? (
              <p className="text-caption wrap-anywhere text-muted-foreground">{entry.evidence}</p>
            ) : null}
            {entry.projectId !== null ? (
              <p className="text-caption text-muted-foreground">
                Project: {projectName(entry.projectId) ?? `#${String(entry.projectId)}`}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TailorResumeScreen({ stream }: { stream?: DraftStream | undefined }) {
  const { id = '' } = useParams();
  const valid = isValidId(id);
  const queryClient = useQueryClient();
  const source = useMemo(() => stream ?? defaultDraftStream(), [stream]);
  const lists = useApiQuery<TailoringAnswer>(apiKey(tailoringPath(id)), tailoringPath(id), {
    enabled: valid,
  });
  const home = useApiQuery<Home>(apiKey(homePath), homePath, { enabled: valid });
  const variants = useApiQuery<{ variants: ResumeVariant[] }>(
    apiKey(variantsPath(id)),
    variantsPath(id),
    { enabled: valid },
  );
  const { rows: applications } = useListQuery(applicationList);
  const { rows: projects } = useListQuery(projectList);
  const application = applications?.find((item) => String(item.id) === id);
  const { notice, status: say, error, clear } = useNotice();

  const [status, setStatus] = useState<Status>('idle');
  const [text, setText] = useState('');
  const [tools, setTools] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [stopped, setStopped] = useState(false);
  // The working copy: a finished or stopped answer, or a saved version opened for editing.
  const [draft, setDraft] = useState<VariantDraft | null>(null);
  // The saved version that is open for editing, with its stored text; null for an answer that was never saved.
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const received = useRef('');
  // An answer that was never saved counts as unsaved even when it was not edited (#526).
  const dirty = draft !== null && draft.body !== editing?.body;
  const { guard, dialogProps } = useUnsavedChanges({ dirty });

  useEffect(() => () => abort.current?.abort(), []);

  const saved = lists.data?.tailoring ?? null;
  const baseResume = home.data?.resume ?? '';
  const ready = saved !== null && saved.requirements.length + saved.preferred.length > 0;
  const hasBase = baseResume.trim() !== '';
  const projectName = (projectId: number) => projects?.find((p) => p.id === projectId)?.name;

  const finish = (answer: string) => {
    setDraft(splitVariant(answer));
    setEditing(null);
  };

  const run = async () => {
    if (!saved) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    // The working copy stays until the new answer is there, and shows again when the run fails.
    setStatus('running');
    setText('');
    setTools([]);
    setProblem('');
    setStopped(false);
    clear();
    received.current = '';
    try {
      await source(buildVariantPrompt(baseResume, saved), {
        signal: controller.signal,
        onText: (delta) => {
          received.current += delta;
          if (!controller.signal.aborted) setText(received.current);
        },
        onTool: (tool) => {
          if (!controller.signal.aborted) setTools((all) => [...all, tool]);
        },
      });
      if (controller.signal.aborted) return;
      if (received.current.trim() === '')
        throw new DraftError('The AI service sent an empty answer. Try again.');
      finish(received.current);
      setStatus('done');
    } catch (cause) {
      if (controller.signal.aborted) return;
      setProblem(
        cause instanceof DraftError ? cause.message : 'Could not write the resume. Try again.',
      );
      setStatus('failed');
    }
  };

  // Stop keeps what arrived as an editable draft, like the AI draft (#368).
  const stop = () => {
    abort.current?.abort();
    if (received.current.trim() === '') {
      setStatus('idle');
      return;
    }
    finish(received.current);
    setStopped(true);
    setStatus('done');
  };

  async function save() {
    if (!draft) return;
    setSaving(true);
    clear();
    try {
      const ids = new Set((projects ?? []).map((project) => project.id));
      const { items, dropped } = cleanCoverage(draft.coverage, ids);
      const payload = { body: draft.body, coverage: items };
      if (editing === null) await variantApi.create(id, payload);
      else await variantApi.update(id, editing.id, payload);
      await queryClient.invalidateQueries({ queryKey: apiKey(variantsPath(id)) });
      say(
        dropped > 0
          ? `Saved. ${String(dropped)} project ${dropped === 1 ? 'link' : 'links'} that no stored project matches ${dropped === 1 ? 'was' : 'were'} removed.`
          : 'Saved.',
      );
      setDraft(null);
      setEditing(null);
      setStatus('idle');
      setText('');
    } catch (cause) {
      error(cause);
    } finally {
      setSaving(false);
    }
  }

  async function remove(variant: ResumeVariant) {
    try {
      await variantApi.remove(id, variant.id);
      await queryClient.invalidateQueries({ queryKey: apiKey(variantsPath(id)) });
      if (editing?.id === variant.id) {
        setDraft(null);
        setEditing(null);
      }
      say('Version deleted.');
    } catch (cause) {
      error(cause);
      throw cause;
    }
  }

  const loading = valid && (lists.isPending || home.isPending);
  const list = variants.data?.variants ?? [];

  return (
    <section aria-labelledby="page-title" aria-busy={loading} className="flex flex-col gap-6">
      <PageHeader
        backTo={{ to: `/applications/${id}/tailor`, label: 'Requirements' }}
        title={application?.companyName ? `${application.companyName} resume` : 'Tailored resume'}
      />
      {!valid ? <Notice notice={{ kind: 'error', text: invalidAddressText }} /> : null}
      {loading ? <SkeletonList rows={3} /> : null}
      {valid && (lists.isError || home.isError) ? (
        <Notice
          notice={{ kind: 'error', text: 'Could not load the requirements or the Home resume.' }}
        />
      ) : null}
      <Notice notice={notice} />
      {valid && !loading && lists.data && !ready ? (
        <div className="flex flex-col gap-2">
          <Notice
            notice={{ kind: 'error', text: 'Save the requirements of this posting first.' }}
          />
          <div>
            <Button asChild variant="outline">
              <Link to={`/applications/${id}/tailor`}>Requirements</Link>
            </Button>
          </div>
        </div>
      ) : null}
      {valid && !loading && ready && !hasBase ? (
        <div className="flex flex-col gap-2">
          <Notice notice={{ kind: 'error', text: 'The Home resume is empty. Write it first.' }} />
          <div>
            <Button asChild variant="outline">
              <Link to="/home/edit">Edit Home</Link>
            </Button>
          </div>
        </div>
      ) : null}
      {ready && hasBase ? (
        <div className="flex flex-wrap items-center gap-2">
          {status === 'running' ? (
            <Button variant="outline" onClick={stop}>
              <Square aria-hidden />
              Stop
            </Button>
          ) : (
            <Button disabled={saving} onClick={() => guard(() => void run())}>
              <AssistantIcon aria-hidden />
              {status === 'idle' && draft === null ? 'Write tailored resume' : 'Write again'}
            </Button>
          )}
        </div>
      ) : null}
      <DraftStatus
        running={status === 'running'}
        ready={status === 'done' && !stopped && draft !== null}
      />
      {status === 'running' && text.trim() === '' ? (
        // Hidden from screen readers: DraftStatus says it.
        <div aria-hidden>
          <ThinkingIndicator label="Thinking…" />
        </div>
      ) : null}
      <ContextPills
        label="Read from your data:"
        items={[...new Set(tools.map((tool) => toolData[tool] ?? tool))]}
      />
      <Notice
        notice={
          status === 'failed'
            ? { kind: 'error', text: problem }
            : stopped && status === 'done'
              ? { kind: 'status', text: 'Stopped. The text received so far is kept below.' }
              : undefined
        }
      />
      {status === 'failed' ? (
        <div>
          <Button variant="outline" disabled={saving} onClick={() => guard(() => void run())}>
            <RetryIcon aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}
      {(status === 'running' || (status === 'failed' && draft === null)) && text.trim() !== '' ? (
        <article aria-label="AI resume" className="flex flex-col gap-2 rounded-xl border p-4">
          <p className="text-caption text-muted-foreground">
            {status === 'failed' ? 'The resume below is incomplete. ' : ''}
            Check every statement before you use it. It is not saved yet.
          </p>
          <StreamingText text={splitVariant(text).body} streaming={status === 'running'} />
        </article>
      ) : null}
      {draft && status !== 'running' ? (
        <div className="flex flex-col gap-4 rounded-xl border p-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="variant-body" className="text-body-sm font-medium">
              {editing === null ? 'Tailored resume' : 'Saved version'}
            </label>
            <Textarea
              id="variant-body"
              rows={16}
              value={draft.body}
              limit={50_000}
              readOnly={saving}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
          </div>
          <CoverageReport coverage={draft.coverage} projectName={projectName} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={saving || draft.body.trim() === ''} onClick={() => void save()}>
              <SaveIcon aria-hidden />
              {editing === null ? 'Save as new version' : 'Save changes'}
            </Button>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() =>
                guard(() => {
                  setDraft(null);
                  setEditing(null);
                  setStatus('idle');
                })
              }
            >
              Discard
            </Button>
          </div>
        </div>
      ) : null}
      <section aria-label="Saved versions" className="flex flex-col gap-3">
        <h2 className="text-body font-semibold">Saved versions</h2>
        {variants.isPending && valid ? <SkeletonList rows={2} /> : null}
        {variants.data && list.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">No versions yet</p>
        ) : null}
        {list.length > 0 ? (
          <ul aria-label="Versions" className="flex flex-col gap-2">
            {list.map((variant, index) => (
              <li
                key={variant.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="text-body-sm font-medium">
                    Version {list.length - index}
                    {index === 0 ? ' (newest)' : ''}
                  </span>
                  <span className="text-caption text-muted-foreground">
                    {serviceToday(new Date(variant.createdAt))} ·{' '}
                    {coverageCounts(variant.coverage).not} not covered
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link
                      to={`/applications/${id}/tailor/review/${String(variant.id)}`}
                      aria-label={`Review version ${String(list.length - index)}`}
                    >
                      Review
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Edit version ${String(list.length - index)}`}
                    // During a run the finished answer would replace the opened version; Stop comes first.
                    disabled={status === 'running' || saving}
                    onClick={() =>
                      guard(() => {
                        setDraft({ body: variant.body, coverage: variant.coverage });
                        setEditing({ id: variant.id, body: variant.body });
                        setStatus('idle');
                        clear();
                      })
                    }
                  >
                    <EditIcon aria-hidden />
                    Edit
                  </Button>
                  <ConfirmDialog
                    title="Delete this version?"
                    description={`The saved text and its coverage report will be deleted${dirty && editing?.id === variant.id ? ', and your unsaved changes to it' : ''}. This cannot be undone.`}
                    onConfirm={() => remove(variant)}
                    trigger={
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Delete version ${String(list.length - index)}`}
                      >
                        <DeleteIcon aria-hidden />
                        Delete
                      </Button>
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      <UnsavedChangesDialog {...dialogProps} />
    </section>
  );
}
