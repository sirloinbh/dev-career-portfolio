import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Notice } from './components/ui/notice';
import { Spinner } from './components/ui/spinner';
import { RequestError } from './lib/api';
import { errorText, useNotice } from './lib/use-notice';
import { StickyActionBar } from './ui-local/sticky-action-bar';

// What every portfolio item form shares (#39 structure, shared from #41): the server validates, and
// its messages are shown under the field they are about.

/**
 * The value to send for a date input. A date typed only in part ("2023-12-__") reads as '' in the
 * browser, which an optional date would save as "no date" (a job still held, say). It goes as text
 * the server refuses instead, so the message appears under that field. A disabled input is
 * not the user's to finish, so it sends its value as is.
 */
export function typedDate(input: HTMLInputElement | null, value: string) {
  return input && !input.disabled && input.validity.badInput ? 'incomplete' : value;
}

/**
 * The field of a flat form that a validation path names, or undefined: the server's paths start with the input's key
 * (`company`, or `technologies.3` for one list item), and those are the form's keys too. `form` is any value of the
 * form, such as its empty one.
 */
export const flatFieldOf =
  <F extends string>(form: Record<F, unknown>) =>
  (path: string): F | undefined => {
    const key = path.split('.')[0];
    return key !== undefined && Object.hasOwn(form, key) ? (key as F) : undefined;
  };

/**
 * Form state for one item form. `fieldOf` maps the path of a 400 body's `fields` entry to the form field it is
 * about. `submit(save)` runs the save, and on failure shows each message under its field and focuses the first
 * one in the page; a message that names no field goes in the notice below the form. A 409 has no paths:
 * `conflictField` (a taken skill name) is the field its message belongs under. `value` is the form's state (plain
 * JSON): the form also counts as changed when it differs from the first one, which catches changes that raise no
 * change event, such as a removed tag or a day picked in the calendar (#529).
 */
export function useServerForm<F extends string>(
  fieldOf: (path: string) => F | undefined,
  options: { conflictField?: F | undefined; value?: unknown } = {},
) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  // True once the person has changed something; the browser asks before a reload or a closed tab loses it, and
  // Cancel asks first (#197). Following an in-app link is not blocked: BrowserRouter has no blocker.
  const [touched, setTouched] = useState(false);
  const current = JSON.stringify(options.value);
  const [saved, setSaved] = useState(current);
  const dirty = touched || current !== saved;
  const [errors, setErrors] = useState<Partial<Record<F, string>>>({});
  const notice = useNotice();
  const submitButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  // Where focus goes after a failed save: the first field with a message, or Save. An effect moves it, because it runs
  // after the render that enables Save again; an animation frame can come before it, and a disabled button takes no
  // focus (#583). A new object each time, so the same place gets focus again.
  const [failed, setFailed] = useState<{ field: HTMLElement | undefined }>();
  useEffect(() => {
    if (failed) (failed.field ?? submitButton.current)?.focus();
  }, [failed]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const fieldId = (field: F) => `${id}-${field}`;

  /** aria props that tie a field to its hints and to the server's message about it. */
  const describe = (field: F, ...hints: string[]) => {
    const invalid = errors[field] !== undefined;
    const ids = [...hints, invalid ? `${fieldId(field)}-error` : undefined]
      .filter(Boolean)
      .join(' ');
    return { 'aria-invalid': invalid || undefined, 'aria-describedby': ids || undefined };
  };

  const errorFor = (field: F) =>
    errors[field] !== undefined ? (
      <p id={`${fieldId(field)}-error`} className="text-body-sm break-keep text-destructive">
        {errors[field]}
      </p>
    ) : null;

  const clearError = (field: F) => setErrors((current) => ({ ...current, [field]: undefined }));

  /**
   * For the form's `onChange` (change events bubble up to it): the form counts as changed, and the message under a field goes as soon as that field
   * is edited, so a message about text that is already fixed never stays on screen. A group of inputs (radios in a
   * fieldset) counts as one field when the group has the field's id.
   */
  const clearOnEdit = (event: FormEvent<HTMLFormElement>) => {
    setTouched(true);
    const target = event.target as Node;
    for (const field of Object.keys(errors) as F[]) {
      const element = document.getElementById(fieldId(field));
      const inGroup = target instanceof HTMLElement && target.id.startsWith(`${fieldId(field)}-`);
      if (errors[field] !== undefined && (element?.contains(target) || inGroup)) clearError(field);
    }
  };

  const submit = (save: () => Promise<unknown>) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrors({});
    notice.clear();
    save().then(
      () => {
        setTouched(false);
        setSaved(current);
      },
      (error: unknown) => {
        setPending(false);
        const message = errorText(error, 'Could not save');
        const byField: Partial<Record<F, string[]>> = {};
        const unplaced: string[] = [];
        const place = (field: F | undefined, text: string) => {
          if (field === undefined) unplaced.push(text);
          else if (!byField[field]?.includes(text)) (byField[field] ??= []).push(text);
        };
        if (error instanceof RequestError && error.status === 400 && error.fields.length > 0) {
          for (const item of error.fields) place(fieldOf(item.path), item.message);
        } else if (error instanceof RequestError && error.status === 409) {
          place(options.conflictField, message);
        } else {
          unplaced.push(message);
        }
        if (unplaced.length) notice.error(unplaced.join(', '));
        const placed = Object.keys(byField) as F[];
        const first = placed
          .map((field) => document.getElementById(fieldId(field)))
          .filter((element) => element !== null)
          .sort((a, b) =>
            a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
          )[0];
        // Without a field, Save gets back the focus it dropped while disabled, so keyboard users stay in the form.
        setFailed({ field: first });
        if (!first) return;
        // Show each message under its input and move to the first, so it is read with the field.
        setErrors(
          Object.fromEntries(placed.map((field) => [field, byField[field]?.join(', ')])) as Partial<
            Record<F, string>
          >,
        );
      },
    );
  };

  /** With `sticky`, Save and Cancel stay at the bottom of the screen while the form is longer than it (#367). */
  const actions = ({
    submitLabel,
    cancelTo,
    sticky = false,
  }: {
    submitLabel: string;
    cancelTo: string;
    sticky?: boolean;
  }) => {
    const Bar = sticky ? StickyActionBar : 'div';
    return (
      <>
        <Notice notice={notice.notice} />
        <Bar className="flex flex-wrap gap-2">
          <Button
            ref={submitButton}
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
          >
            {pending ? <Spinner size="sm" label="Saving" /> : null}
            {submitLabel}
          </Button>
          {dirty && !pending ? (
            <ConfirmDialog
              title="Discard what you typed?"
              description="Your changes have not been saved and will be lost."
              confirmLabel="Discard"
              cancelLabel="Keep editing"
              onConfirm={() => navigate(cancelTo)}
              trigger={
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              }
            />
          ) : (
            <Button asChild variant="outline">
              <Link to={cancelTo}>Cancel</Link>
            </Button>
          )}
        </Bar>
      </>
    );
  };

  /** For changes that raise no change event, such as adding, moving or removing a cover letter question. */
  const markDirty = () => setTouched(true);

  return {
    pending,
    dirty,
    fieldId,
    describe,
    errorFor,
    clearError,
    clearOnEdit,
    markDirty,
    submit,
    actions,
  };
}
