// Local fallback for the thinking-indicator pattern. Replace with the design-system version when sirloinbh/design-system#124 ships.
import { Spinner } from '../components/ui/spinner';

/** Shown from the moment a question is sent until the first word arrives. */
export function ThinkingIndicator({ label = 'Thinking…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
      <Spinner size="sm" aria-hidden />
      <p role="status">{label}</p>
    </div>
  );
}
