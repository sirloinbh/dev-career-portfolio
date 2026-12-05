import { ArrowRight } from 'lucide-react';

import {
  applicationStatusLabels,
  applicationStatusVariant,
  type StatusChange,
  useStatusHistory,
} from './application-data';
import { Badge } from './components/ui/badge';
import { SkeletonList } from './components/ui/skeleton';
import { errorText } from './lib/use-notice';
import { Timeline } from './ui-local/timeline';

// The stage changes of one application (#229), oldest first. Read-only: a change is made by editing the
// application and choosing another status, or with Move to on the Cover letters screen.

function ChangeText({ change }: { change: StatusChange }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {change.fromStatus ? (
        <>
          <Badge variant="outline">{applicationStatusLabels[change.fromStatus]}</Badge>
          <ArrowRight aria-label="changed to" className="size-4 text-muted-foreground" />
        </>
      ) : (
        <span className="text-muted-foreground">Started as</span>
      )}
      <Badge variant={applicationStatusVariant[change.status]}>
        {applicationStatusLabels[change.status]}
      </Badge>
    </span>
  );
}

export function StatusHistory({
  applicationId,
  enabled,
}: {
  applicationId: string;
  enabled: boolean;
}) {
  const history = useStatusHistory(applicationId, enabled);
  return (
    <section aria-labelledby="status-history-title" className="flex flex-col gap-2">
      <h2 id="status-history-title" className="text-body font-semibold">
        Status history
      </h2>
      {history.isPending && enabled ? <SkeletonList rows={2} /> : null}
      {history.isError ? (
        <p role="alert" className="text-body-sm text-destructive">
          Could not load the status history. {errorText(history.error)}
        </p>
      ) : null}
      {history.data ? (
        <Timeline
          label="Status changes"
          entries={history.data.history.map((change) => ({
            key: change.id,
            date: change.date,
            content: <ChangeText change={change} />,
          }))}
        />
      ) : null}
    </section>
  );
}
