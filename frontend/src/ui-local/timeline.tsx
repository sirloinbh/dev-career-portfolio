// Local fallback for the timeline pattern. Replace with the design-system version when sirloinbh/design-system#121 ships.
import type { ReactNode } from 'react';

import { formatDate } from '../lib/format';

export type TimelineEntry = { key: string | number; date: string; content: ReactNode };

/** A vertical timeline: a dot and a line down the side, the date over each entry. Entries are shown as given. */
export function Timeline({ label, entries }: { label: string; entries: TimelineEntry[] }) {
  return (
    <ol aria-label={label} className="flex max-w-xl flex-col">
      {entries.map((entry, index) => (
        <li key={entry.key} className="relative flex gap-3 pb-5 last:pb-0">
          {index < entries.length - 1 ? (
            <span aria-hidden className="absolute top-3 bottom-0 left-[0.3125rem] w-px bg-border" />
          ) : null}
          <span aria-hidden className="relative mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" />
          <div className="flex min-w-0 flex-col gap-1">
            <time dateTime={entry.date} className="text-caption text-muted-foreground">
              {formatDate(entry.date)}
            </time>
            <div className="text-body-sm">{entry.content}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}
