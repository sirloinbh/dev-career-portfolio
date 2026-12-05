// Local fallback for the streaming-text pattern. Replace with the design-system version when sirloinbh/design-system#124 ships.
/** Text that is still arriving: it keeps its line breaks and ends with a caret while `streaming`. */
export function StreamingText({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <p className="text-body-sm wrap-anywhere whitespace-pre-wrap">
      {text}
      {streaming ? (
        <span aria-hidden data-slot="streaming-caret" className="ml-0.5 animate-pulse">
          ▍
        </span>
      ) : null}
    </p>
  );
}
