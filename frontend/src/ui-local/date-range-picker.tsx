// Local fallback for the date-range-picker pattern. Replace with the design-system version when sirloinbh/design-system#120 ships.
import type { ReactNode } from 'react';

import { DateField } from '../components/ui/date-field';
import { isDate } from '../components/ui/date-fields';
import { Label } from '../components/ui/label';
import { Switch } from '../components/ui/switch';

type Side = {
  /** Id of the text field, so a label, a server message and focus can find it. */
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** aria-invalid and aria-describedby for the server's message about the field. */
  describe?: Record<string, unknown>;
  /** The server's message about the field, shown under it. */
  error?: ReactNode;
};

/**
 * A start and an end date side by side. Both are typed or picked from a calendar (never the browser's native date
 * picker). With `ongoing`, a switch says the range has no end yet: the end date is cleared and locked while it is
 * on. Without it, `endDisabled` locks the end date for a reason the form already shows (such as Enrolled).
 */
export function DateRangePicker({
  start,
  end,
  ongoing,
  endDisabled = false,
}: {
  start: Side;
  end: Side;
  ongoing?:
    | { label: string; id: string; checked: boolean; onChange: (checked: boolean) => void }
    | undefined;
  endDisabled?: boolean | undefined;
}) {
  const locked = endDisabled || ongoing?.checked === true;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={start.id}>{start.label}</Label>
          <DateField
            id={start.id}
            label={start.label}
            value={start.value}
            onValueChange={start.onChange}
            required
            {...start.describe}
          />
          {start.error}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={end.id}>{end.label}</Label>
          <DateField
            id={end.id}
            label={end.label}
            value={locked ? '' : end.value}
            onValueChange={end.onChange}
            {...(isDate(start.value) ? { min: start.value } : {})}
            disabled={locked}
            {...end.describe}
          />
          {end.error}
        </div>
      </div>
      {ongoing ? (
        <div className="flex items-center gap-2">
          <Switch id={ongoing.id} checked={ongoing.checked} onCheckedChange={ongoing.onChange} />
          <Label htmlFor={ongoing.id}>{ongoing.label}</Label>
        </div>
      ) : null}
    </div>
  );
}
