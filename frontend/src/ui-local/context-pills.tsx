// Local fallback for the context-pills pattern. Replace with the design-system version when sirloinbh/design-system#124 ships.
/** Small labels naming what the answer was based on. Renders nothing for an empty list. */
export function ContextPills({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-caption text-muted-foreground">{label}</span>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item} className="rounded-full border px-2 py-0.5 text-caption">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
