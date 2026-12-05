// Local fallback for the range-slider pattern. Replace with the design-system version when sirloinbh/design-system#121 ships.
import { useId } from 'react';

import { cn } from '../lib/utils';

/** A labeled native range input (keyboard, touch and screen readers for free) with its current value as text. */
export function RangeSlider({
  label,
  value,
  min,
  max,
  step = 1,
  valueText,
  onValueChange,
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** How the value reads aloud and on screen, for example "80 px per year". */
  valueText: string;
  onValueChange: (value: number) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div data-slot="range-slider" className={cn('flex items-center gap-3', className)}>
      <label htmlFor={id} className="text-body-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText}
        onChange={(event) => onValueChange(Number(event.target.value))}
        className="h-6 min-w-32 flex-1 accent-primary"
      />
      <span className="text-meta text-muted-foreground" aria-hidden="true">
        {valueText}
      </span>
    </div>
  );
}
