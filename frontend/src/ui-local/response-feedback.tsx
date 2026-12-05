// Local fallback for the response-feedback pattern. Replace with the design-system version when sirloinbh/design-system#124 ships.
import { ThumbsDown, ThumbsUp } from 'lucide-react';

import { Button } from '../components/ui/button';

export type Feedback = 'useful' | 'not_useful';

/** Two toggle buttons: pressing the chosen one again clears the feedback. */
export function ResponseFeedback({
  subject,
  value,
  onChange,
}: {
  /** What is rated, for the screen reader, such as the question. */
  subject: string;
  value: Feedback | null | undefined;
  onChange: (value: Feedback | null) => void;
}) {
  const pick = (next: Feedback) => onChange(value === next ? null : next);
  return (
    <div role="group" aria-label={`Was this answer useful? ${subject}`} className="flex gap-1">
      <Button
        size="sm"
        variant="ghost"
        aria-pressed={value === 'useful'}
        aria-label={`Useful: ${subject}`}
        onClick={() => pick('useful')}
      >
        <ThumbsUp aria-hidden />
        Useful
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-pressed={value === 'not_useful'}
        aria-label={`Not useful: ${subject}`}
        onClick={() => pick('not_useful')}
      >
        <ThumbsDown aria-hidden />
        Not useful
      </Button>
    </div>
  );
}
