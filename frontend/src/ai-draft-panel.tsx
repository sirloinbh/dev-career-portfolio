import { RotateCcw, Sparkles, Square } from 'lucide-react';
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

// "Draft with AI" for one uploaded form (#303): streams an answer per question from the form's text and shows it
// below. Nothing is saved here; the notice says so.

type Status = 'idle' | 'running' | 'done' | 'failed';

export function AiDraftPanel({ formText, stream }: { formText: string; stream?: DraftStream }) {
  // The default is read once: it depends only on the address.
  const source = useMemo(() => stream ?? defaultDraftStream(), [stream]);
  const [status, setStatus] = useState<Status>('idle');
  const [text, setText] = useState('');
  const [tools, setTools] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const run = async () => {
    if (!source) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStatus('running');
    setText('');
    setTools([]);
    setProblem('');
    let received = '';
    try {
      await source(buildDraftPrompt(formText), {
        signal: controller.signal,
        onText: (delta) => {
          received += delta;
          if (!controller.signal.aborted) setText(received);
        },
        onTool: (tool) => {
          if (!controller.signal.aborted) setTools((all) => [...all, tool]);
        },
      });
      if (controller.signal.aborted) return;
      if (received.trim() === '')
        throw new DraftError('The AI service sent an empty answer. Try again.');
      setStatus('done');
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(
        error instanceof DraftError ? error.message : 'Could not draft the answers. Try again.',
      );
      setStatus('failed');
    }
  };

  const stop = () => {
    abort.current?.abort();
    setStatus('idle');
  };

  const blocks = splitDraft(text);
  const hasText = formText.trim() !== '';

  return (
    <section aria-label="Draft with AI" className="flex flex-col gap-3 border-t pt-3">
      <div className="flex flex-wrap items-center gap-2">
        {status === 'running' ? (
          <Button size="sm" variant="outline" onClick={stop}>
            <Square aria-hidden />
            Stop
          </Button>
        ) : (
          <Button size="sm" disabled={!source || !hasText} onClick={() => void run()}>
            <Sparkles aria-hidden />
            {status === 'idle' ? 'Draft with AI' : 'Draft again'}
          </Button>
        )}
        {!source ? (
          <span className="text-caption text-muted-foreground">
            The AI service is available on the deployed site only.
          </span>
        ) : null}
        {source && !hasText ? (
          <span className="text-caption text-muted-foreground">
            Add the form&apos;s text first.
          </span>
        ) : null}
      </div>
      <Notice
        notice={
          status === 'running'
            ? {
                kind: 'status',
                text:
                  tools.length === 0
                    ? 'Starting the AI draft…'
                    : `Read your data (${tools.join(', ')}). Writing the draft…`,
              }
            : status === 'failed'
              ? { kind: 'error', text: problem }
              : undefined
        }
      />
      {status === 'failed' ? (
        <div>
          <Button size="sm" variant="outline" onClick={() => void run()}>
            <RotateCcw aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}
      {blocks.length > 0 ? (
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
              <p className="text-body-sm wrap-anywhere whitespace-pre-wrap">{block.answer}</p>
            </div>
          ))}
        </article>
      ) : null}
    </section>
  );
}
