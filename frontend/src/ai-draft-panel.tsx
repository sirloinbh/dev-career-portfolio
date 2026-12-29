import { Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  buildDraftPrompt,
  defaultDraftStream,
  DraftError,
  type DraftStream,
  splitDraft,
} from './ai-draft';
import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { deleteItem } from './delete-item';
import { DraftStatus } from './draft-status';
import { AssistantIcon, RetryIcon } from './lib/icons';
import { useRefreshList } from './list-query';
import {
  maxDraftBlocks,
  resumeDraftApi,
  type ResumeDraftBlock,
  resumeDraftPath,
  useResumeDraft,
} from './resume-draft-data';
import { ResumeDraftEditor } from './resume-draft-editor';
import { ContextPills } from './ui-local/context-pills';
import { StreamingText } from './ui-local/streaming-text';
import { ThinkingIndicator } from './ui-local/thinking-indicator';

// "Draft with AI" for one uploaded form (#303): streams an answer per question from the form's text and shows it
// below. Nothing is saved here; the notice says so.

/** The finished answer as draft blocks: at most the server's ten, each marked as AI-written. */
function toBlocks(text: string): ResumeDraftBlock[] {
  return splitDraft(text)
    .slice(0, maxDraftBlocks)
    .map((block, index) => ({
      question: block.question || `Answer ${String(index + 1)}`,
      answer: block.answer,
      aiWritten: true,
    }));
}

/** What the AI read, named for a person: the stored data behind each read-only tool. */
const toolData: Record<string, string> = {
  list_careers: 'Careers',
  list_educations: 'Education',
  list_projects: 'Projects',
  list_certifications: 'Certifications',
  list_skills: 'Skills',
};

type Status = 'idle' | 'running' | 'done' | 'failed';

export function AiDraftPanel({
  formId,
  formText,
  stream,
}: {
  formId: number;
  formText: string;
  stream?: DraftStream | undefined;
}) {
  const source = useMemo(() => stream ?? defaultDraftStream(), [stream]);
  const [status, setStatus] = useState<Status>('idle');
  const [text, setText] = useState('');
  const [tools, setTools] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const abort = useRef<AbortController | null>(null);
  const savedDraft = useResumeDraft(formId);
  const refreshSaved = useRefreshList(resumeDraftPath(formId));
  // The blocks of a draft that finished streaming and is not saved yet; null shows the saved draft instead.
  const [generated, setGenerated] = useState<{ run: number; blocks: ResumeDraftBlock[] } | null>(
    null,
  );
  const runs = useRef(0);
  const received = useRef('');
  const [stopped, setStopped] = useState(false);
  // The editor reports whether its text differs from what is saved; a new run then asks first (#526).
  const [dirty, setDirty] = useState(false);
  const { guard, dialogProps } = useUnsavedChanges({ dirty });

  useEffect(() => () => abort.current?.abort(), []);

  const run = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStatus('running');
    setText('');
    setTools([]);
    setProblem('');
    setStopped(false);
    received.current = '';
    try {
      await source(buildDraftPrompt(formText), {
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
      runs.current += 1;
      setGenerated({ run: runs.current, blocks: toBlocks(received.current) });
      setStatus('done');
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(
        error instanceof DraftError ? error.message : 'Could not draft the answers. Try again.',
      );
      setStatus('failed');
    }
  };

  // Stop ends the stream and keeps what arrived: it becomes an editable draft, like a finished one (#368).
  const stop = () => {
    abort.current?.abort();
    if (received.current.trim() === '') {
      setStatus('idle');
      return;
    }
    runs.current += 1;
    setGenerated({ run: runs.current, blocks: toBlocks(received.current) });
    setStopped(true);
    setStatus('done');
  };

  const blocks = splitDraft(text);
  const savedBlocks = savedDraft.data?.blocks ?? [];
  const hasText = formText.trim() !== '';
  const hasDraft = generated !== null || savedBlocks.length > 0;

  return (
    <section aria-label="Draft with AI" className="flex flex-col gap-3 border-t pt-3">
      <div className="flex flex-wrap items-center gap-2">
        {status === 'running' ? (
          <Button size="sm" variant="outline" onClick={stop}>
            <Square aria-hidden />
            Stop
          </Button>
        ) : (
          <Button size="sm" disabled={!hasText} onClick={() => guard(() => void run())}>
            <AssistantIcon aria-hidden />
            {status === 'idle' ? 'Draft with AI' : 'Draft again'}
          </Button>
        )}
        {!hasText ? (
          <span className="text-caption text-muted-foreground">
            Add the form&apos;s text first.
          </span>
        ) : null}
      </div>
      <DraftStatus
        running={status === 'running'}
        ready={status === 'done' && !stopped && generated !== null}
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
          <Button size="sm" variant="outline" onClick={() => guard(() => void run())}>
            <RetryIcon aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}
      {(status === 'running' || (status === 'failed' && !hasDraft)) && blocks.length > 0 ? (
        <article aria-label="AI draft" className="flex flex-col gap-3 rounded-xl border p-3">
          <p className="text-caption break-keep text-muted-foreground">
            {status === 'failed'
              ? 'The draft below is incomplete. '
              : 'AI wrote this draft from your saved resume data. '}
            Check every statement before you use it. It is not saved yet.
          </p>
          {blocks.map((block, index) => (
            <div key={`${String(index)}-${block.question}`} className="flex flex-col gap-1">
              {block.question ? (
                <h4 className="text-body-sm font-semibold wrap-anywhere">{block.question}</h4>
              ) : null}
              <StreamingText
                text={block.answer}
                streaming={status === 'running' && index === blocks.length - 1}
              />
            </div>
          ))}
        </article>
      ) : null}
      {/* Hidden, not unmounted, during a run: the edited text comes back when the run fails or is stopped early. */}
      <div hidden={status === 'running'}>
        {generated ? (
          <ResumeDraftEditor
            key={`generated-${String(generated.run)}`}
            initial={generated.blocks}
            saved={undefined}
            savedAt={undefined}
            stream={source}
            onDirtyChange={setDirty}
            onSave={async (next) => {
              await resumeDraftApi.save(formId, next);
              await refreshSaved();
              // A run that finished during the save has its own draft, which stays.
              setGenerated((current) => (current?.run === generated.run ? null : current));
            }}
            onDelete={undefined}
          />
        ) : savedBlocks.length > 0 ? (
          <ResumeDraftEditor
            key={`saved-${savedBlocks.map((b) => b.updatedAt).join()}`}
            initial={savedBlocks}
            saved={savedBlocks}
            savedAt={savedBlocks[0]?.updatedAt}
            stream={source}
            onDirtyChange={setDirty}
            onSave={async (next) => {
              await resumeDraftApi.save(formId, next);
              await refreshSaved();
            }}
            onDelete={async () => {
              await deleteItem({
                remove: () => resumeDraftApi.remove(formId),
                noun: 'draft',
                name: 'Saved AI draft',
              });
              await refreshSaved();
            }}
          />
        ) : null}
      </div>
      <UnsavedChangesDialog {...dialogProps} />
    </section>
  );
}
