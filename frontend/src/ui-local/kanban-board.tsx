// Local fallback for the kanban-board pattern. Replace with the design-system version when sirloinbh/design-system#121 ships.
import { type DragEvent, type HTMLAttributes, type ReactNode, useState } from 'react';

import { cn } from '../lib/utils';

export type KanbanColumn<T> = { id: string; label: string; items: T[] };

/** What a card spreads on its own element so it can be dragged to another column. */
export type KanbanDragProps = Pick<
  HTMLAttributes<HTMLElement>,
  'draggable' | 'onDragStart' | 'onDragEnd'
>;

const dragType = 'application/x-kanban-card';

/**
 * Columns side by side, one card list each, with a count in each header. A card can be dragged to another column
 * (`onMove` gets the card's key and the column id). Dragging is the pointer way; a card must also offer a button or
 * menu for the keyboard and touch (the board cannot know what a move means for the card).
 */
export function KanbanBoard<T>({
  label,
  columns,
  itemKey,
  renderCard,
  onMove,
}: {
  label: string;
  columns: KanbanColumn<T>[];
  itemKey: (item: T) => string | number;
  renderCard: (item: T, dragProps: KanbanDragProps) => ReactNode;
  onMove: (key: string, columnId: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const drop = (event: DragEvent, columnId: string) => {
    event.preventDefault();
    setOver(null);
    setDragging(null);
    const key = event.dataTransfer.getData(dragType);
    if (key) onMove(key, columnId);
  };
  return (
    <div
      role="group"
      aria-label={label}
      className="grid [grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))] items-start gap-4"
    >
      {columns.map((column) => (
        <section
          key={column.id}
          aria-label={column.label}
          data-over={over === column.id || undefined}
          onDragOver={(event) => {
            if (dragging === null) return;
            event.preventDefault();
            setOver(column.id);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
          }}
          onDrop={(event) => drop(event, column.id)}
          className={cn(
            'flex min-h-40 flex-col gap-2 rounded-xl border bg-muted/40 p-2',
            over === column.id && 'border-ring bg-accent/40',
          )}
        >
          <h2 className="flex items-center justify-between px-2 pt-1 text-body-sm font-semibold">
            {column.label}
            <span className="rounded-full bg-muted px-2 text-caption text-muted-foreground">
              <span className="sr-only">Count: </span>
              {column.items.length}
            </span>
          </h2>
          <ul aria-label={`${column.label} cards`} className="flex flex-col gap-2">
            {column.items.map((item) => {
              const key = String(itemKey(item));
              return renderCard(item, {
                draggable: true,
                onDragStart: (event) => {
                  event.dataTransfer.setData(dragType, key);
                  event.dataTransfer.effectAllowed = 'move';
                  setDragging(key);
                },
                onDragEnd: () => {
                  setDragging(null);
                  setOver(null);
                },
              });
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
