import { Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { buildRevisePrompt, DraftError, type DraftStream } from './ai-draft';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { Textarea } from './components/ui/textarea';
import { AssistantIcon, BackIcon, RetryIcon } from './lib/icons';
import { noticeOf } from './lib/notice-of';
import { isDirty, maxDraftAnswer, type ResumeDraftBlock } from './resume-draft-data';
import { ResponseFeedback } from './ui-local/response-feedback';
import { StreamingText } from './ui-local/streaming-text';
import { ThinkingIndicator } from './ui-local/thinking-indicator';

// Editing a draft (#304): each answer is a text box; "Revise with AI" streams a new text next to the old one and
// changes the answer only when it is accepted. An accepted revision can be undone. "Regenerate" asks for a fresh
// version the same way (#368), and each AI-written answer can be marked useful or not (kept with the draft).

const regenerateInstruction = 'Write this answer again from scratch, using my stored data.';

/** `previous`: per accepted revision, the answer before it and the text that was accepted. */
type EditBlock = ResumeDraftBlock & { previous: { answer: string; accepted: string }[] };

function ReviseBox({
  block,
  inputId,
  stream,
  onAccept,
}: {
  block: ResumeDraftBlock;
  inputId: string;
  stream: DraftStream;
  onAccept: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [status, setStatus] = useState<'idle' | 'running' | 'ready' | 'failed'>('idle');
  const [proposal, setProposal] = useState('');
  const [problem, setProblem] = useState('');
  const abort = useRef<AbortController | null>(null);
  // What the last run asked, for Retry: Regenerate asks its own text, which is not in the field (#531).
  const lastAsked = useRef('');

  useEffect(() => () => abort.current?.abort(), []);

  const run = async (asked: string) => {
    if (asked.trim() === '') return;
    lastAsked.current = asked;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStatus('running');
    setProposal('');
    setProblem('');
    let received = '';
    try {
      await stream(buildRevisePrompt(block, asked), {
        signal: controller.signal,
        onText: (delta) => {
          received += delta;
          if (!controller.signal.aborted) setProposal(received);
        },
        onTool: () => undefined,
      });
      if (controller.signal.aborted) return;
      if (received.trim() === '')
        throw new DraftError('The AI service sent an empty answer. Try again.');
      setStatus('ready');
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(
        error instanceof DraftError ? error.message : 'Could not revise the answer. Try again.',
      );
      setStatus('failed');
    }
  };

  const close = () => {
    abort.current?.abort();
    setStatus('idle');
    setProposal('');
    setProblem('');
  };

  if (!open) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setOpen(true)}
          aria-label={`Revise with AI: ${block.question}`}
        >
          <AssistantIcon aria-hidden />
          Revise with AI
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Regenerate answer: ${block.question}`}
          onClick={() => {
            setOpen(true);
            void run(regenerateInstruction);
          }}
        >
          <RetryIcon aria-hidden />
          Regenerate
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <Label htmlFor={inputId}>{`Instruction for: ${block.question}`}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={inputId}
          className="min-w-0 flex-1"
          value={instruction}
          placeholder="For example: shorter, or add my Redis project"
          onChange={(event) => setInstruction(event.target.value)}
        />
        {status === 'running' ? (
          <Button size="sm" variant="outline" onClick={close}>
            <Square aria-hidden />
            Stop
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={instruction.trim() === ''}
            onClick={() => void run(instruction)}
          >
            {status === 'idle' ? 'Revise' : 'Revise again'}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            close();
            setOpen(false);
          }}
        >
          Close
        </Button>
      </div>
      {status === 'running' && proposal === '' ? <ThinkingIndicator label="Revising…" /> : null}
      <Notice notice={status === 'failed' ? { kind: 'error', text: problem } : undefined} />
      {status === 'failed' ? (
        <div>
          <Button size="sm" variant="outline" onClick={() => void run(lastAsked.current)}>
            <RetryIcon aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}
      {proposal !== '' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h5 className="text-caption font-medium text-muted-foreground">Current</h5>
            <p className="text-body-sm wrap-anywhere whitespace-pre-wrap">{block.answer}</p>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <h5 className="text-caption font-medium text-muted-foreground">Revised</h5>
            <StreamingText text={proposal} streaming={status === 'running'} />
          </div>
        </div>
      ) : null}
      {status === 'ready' ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => {
              onAccept(proposal.trim());
              close();
              setOpen(false);
              setInstruction('');
            }}
          >
            Accept
          </Button>
          <Button size="sm" variant="outline" onClick={close}>
            Discard
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Puts back the answer from before the last accepted revision; asks first when that revision was edited by hand. */
function UndoRevision({ block, onUndo }: { block: EditBlock; onUndo: (answer: string) => void }) {
  const last = block.previous.at(-1);
  if (!last) return null;
  const edited = block.answer !== last.accepted;
  const undo = () => onUndo(last.answer);
  const button = (
    <Button size="sm" variant="ghost" onClick={edited ? undefined : undo}>
      <BackIcon aria-hidden />
      Undo the last revision
    </Button>
  );
  return (
    <div>
      {edited ? (
        <ConfirmDialog
          title="Discard your edits?"
          description="You changed this answer after accepting the revision."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          onConfirm={undo}
          trigger={button}
        />
      ) : (
        button
      )}
    </div>
  );
}

export function ResumeDraftEditor({
  initial,
  saved,
  savedAt,
  stream,
  onDirtyChange,
  onSave,
  onDelete,
}: {
  initial: readonly ResumeDraftBlock[];
  /** What is stored now; undefined when the draft was never saved. */
  saved: readonly ResumeDraftBlock[] | undefined;
  savedAt: string | undefined;
  stream: DraftStream | undefined;
  /** Told whether the text differs from what is saved, and false when the editor goes away. Must be stable. */
  onDirtyChange: (dirty: boolean) => void;
  onSave: (blocks: ResumeDraftBlock[]) => Promise<void>;
  onDelete: (() => Promise<void>) | undefined;
}) {
  const [blocks, setBlocks] = useState<EditBlock[]>(() =>
    initial.map((block) => ({ ...block, previous: [] })),
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const plain = blocks.map(({ question, answer, aiWritten, feedback }) => ({
    question,
    answer,
    aiWritten,
    ...(feedback ? { feedback } : {}),
  }));
  const dirty = isDirty(plain, saved);
  const tooLong = blocks.some((block) => block.answer.length > maxDraftAnswer);

  // The panel around the editor asks before unsaved edits are lost (#526).
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const change = (index: number, patch: Partial<EditBlock>) =>
    setBlocks((all) => all.map((block, i) => (i === index ? { ...block, ...patch } : block)));

  const save = async () => {
    setProblem('');
    setSaving(true);
    try {
      await onSave(plain);
    } catch (error) {
      setProblem(
        error instanceof Error && error.message ? error.message : 'Could not save the draft',
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setProblem('');
    try {
      await onDelete?.();
    } catch (error) {
      // Shown below the closed dialog; the draft is still there.
      setProblem(
        error instanceof Error && error.message ? error.message : 'Could not delete the draft',
      );
    }
  };

  return (
    <article aria-label="AI draft" className="flex flex-col gap-4 rounded-xl border p-3">
      <p className="text-caption break-keep text-muted-foreground">
        AI wrote this draft from your saved resume data. Check every statement before you use it.
        {dirty ? ' It is not saved yet.' : ''}
      </p>
      {blocks.map((block, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Label htmlFor={`draft-answer-${String(index)}`} className="wrap-anywhere">
            {block.question}
            {block.aiWritten ? (
              <span className="ml-2 rounded border px-1 text-caption font-normal text-muted-foreground">
                AI-written
              </span>
            ) : null}
          </Label>
          <Textarea
            id={`draft-answer-${String(index)}`}
            value={block.answer}
            limit={maxDraftAnswer}
            readOnly={saving}
            onChange={(event) => change(index, { answer: event.target.value })}
          />
          {block.aiWritten ? (
            <ResponseFeedback
              subject={block.question}
              value={block.feedback}
              onChange={(feedback) => change(index, { feedback })}
            />
          ) : null}
          <UndoRevision
            block={block}
            onUndo={(answer) => change(index, { answer, previous: block.previous.slice(0, -1) })}
          />
          {stream ? (
            <ReviseBox
              block={block}
              inputId={`draft-instruction-${String(index)}`}
              stream={stream}
              onAccept={(text) =>
                change(index, {
                  answer: text,
                  aiWritten: true,
                  previous: [...block.previous, { answer: block.answer, accepted: text }],
                })
              }
            />
          ) : null}
        </div>
      ))}
      <Notice notice={noticeOf(problem)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={saving || !dirty || tooLong} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save draft'}
        </Button>
        {onDelete ? (
          <ConfirmDialog
            title="Delete the saved draft?"
            description="The saved answers and any unsaved changes will be deleted. This cannot be undone."
            onConfirm={remove}
            trigger={
              <Button size="sm" variant="outline" disabled={saving}>
                Delete saved draft
              </Button>
            }
          />
        ) : null}
        <span role="status" className="text-caption text-muted-foreground">
          {dirty
            ? 'Unsaved changes'
            : savedAt
              ? `Saved ${new Date(savedAt).toLocaleString('en-US', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' })}`
              : ''}
        </span>
      </div>
    </article>
  );
}
