// Local fallback for the tag-input pattern (combobox with multi-select tags). Replace with the design-system version when sirloinbh/design-system#120 ships.
import { useRef, useState } from 'react';

import { Button } from '../components/ui/button';
import { Combobox } from '../components/ui/combobox';
import { Label } from '../components/ui/label';

export type Tag = { key: string | number; label: string };

/**
 * The chosen items as removable tags, and a combobox to add more: type to filter `options`, pick one (or press Enter
 * on typed text) and `onSubmit` gets the text. `picked` is true when it came from the list, false when it was typed.
 * With `max`, the count against the limit is shown and adding is locked once it is reached.
 */
export function TagInput({
  id,
  label,
  addLabel,
  listLabel,
  tags,
  onRemove,
  options,
  onSubmit,
  max,
  busy = false,
}: {
  id: string;
  /** Label of the text field. */
  label: string;
  /** Label of the button that adds the typed text. */
  addLabel: string;
  listLabel: string;
  tags: Tag[];
  onRemove: (key: Tag['key']) => void;
  options: readonly string[];
  onSubmit: (text: string, picked: boolean) => void;
  max?: number;
  busy?: boolean;
}) {
  const [text, setText] = useState('');
  // The combobox reports a typed letter and a picked option through the same callback; a change event comes first
  // for typing only.
  const typing = useRef(false);
  const full = max !== undefined && tags.length >= max;
  const submit = (value: string, picked: boolean) => {
    setText('');
    onSubmit(value, picked);
  };
  return (
    <div className="flex flex-col gap-2">
      {tags.length > 0 ? (
        <ul aria-label="Selected" className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <li
              key={tag.key}
              className="flex items-center gap-1 rounded-full border bg-muted py-0.5 pr-0.5 pl-3 text-body-sm"
            >
              <span className="wrap-anywhere break-keep">{tag.label}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 rounded-full"
                aria-label={`Remove ${tag.label}`}
                onClick={() => onRemove(tag.key)}
              >
                <span aria-hidden>×</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {max !== undefined ? (
        <p
          className={full ? 'text-caption text-destructive' : 'text-caption text-muted-foreground'}
          aria-live="polite"
        >
          {tags.length} / {max} selected{full ? '. That is the most you can add.' : ''}
        </p>
      ) : null}
      <Label htmlFor={id}>{label}</Label>
      <div className="flex max-w-md gap-2">
        <div className="min-w-0 flex-1">
          <Combobox
            id={id}
            maxLength={50}
            disabled={full}
            value={text}
            options={options}
            listLabel={listLabel}
            onChange={() => {
              typing.current = true;
            }}
            onValueChange={(value) => {
              if (typing.current) {
                typing.current = false;
                setText(value);
              } else {
                submit(value, true);
              }
            }}
            onKeyDown={(event) => {
              // An option the arrow keys moved to is picked by the combobox itself. Enter on typed text adds it, and
              // must not submit the whole form.
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              if (event.currentTarget.getAttribute('aria-activedescendant')) return;
              event.preventDefault();
              if (text.trim() !== '') submit(text, false);
            }}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy || full}
          onClick={() => submit(text, false)}
        >
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
