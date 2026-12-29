/**
 * Tells a screen reader that the AI started writing and that the draft is ready (#539). Always mounted with only its
 * text changing, because a region inserted together with its text is often not announced. The streamed text stays out.
 */
export function DraftStatus({ running, ready }: { running: boolean; ready: boolean }) {
  return (
    <p role="status" className="sr-only">
      {running ? 'Writing the draft…' : ready ? 'The draft is ready to edit below.' : ''}
    </p>
  );
}
