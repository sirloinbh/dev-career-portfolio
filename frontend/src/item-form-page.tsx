import { useQueryClient } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { useNavigate, useParams } from 'react-router';

import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { invalidAddressText, isValidId } from './entity-id';
import { RequestError } from './lib/api';
import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { type ListQuery, useListQuery, useRefreshList } from './list-query';
import { useListReturn } from './list-return';

// The New and Edit screens of every portfolio item share this shell (#144): the back link, the title, the
// loading, error, not-found and invalid-address states of the Edit screen, and the save-then-go-to-the-list step.
// An entity gives its api calls, texts and `Fields` form; it keeps only what differs.

type FormProps<Form> = {
  initial: Form;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (form: Form) => Promise<unknown>;
};

type Texts = {
  /** The item's name in lower case: "career". */
  noun: string;
  /** The back link: "Career list". */
  backLabel: string;
};

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function NewItemPage<Form>({
  paths,
  texts,
  listPath,
  initial,
  create,
  Fields,
}: {
  paths: { list: string };
  texts: Texts;
  /** The list's API path, refreshed after the save so the list shows the new row. */
  listPath: string;
  initial: Form;
  /** Saves the form and returns the name shown in "Added '…'". */
  create: (form: Form) => Promise<string>;
  Fields: ComponentType<FormProps<Form>>;
}) {
  const navigate = useNavigate();
  const listTo = useListReturn(paths.list);
  const refresh = useRefreshList(listPath);
  const onSubmit = async (form: Form) => {
    const name = await create(form);
    toast.success(`Added '${name}'`);
    await refresh();
    void navigate(listTo);
  };
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title={`Add ${texts.noun}`} backTo={{ to: listTo, label: texts.backLabel }} />
      <Fields initial={initial} submitLabel="Add" cancelTo={listTo} onSubmit={onSubmit} />
    </section>
  );
}

export function EditItemPage<Form, Item extends { id: number }>({
  paths,
  texts,
  list,
  toForm,
  update,
  Fields,
}: {
  paths: { list: string };
  texts: Texts;
  /** The list the row is found in (a module-level constant from the entity's `*-data.ts`). */
  list: ListQuery<Item>;
  toForm: (item: Item) => Form;
  update: (item: Item, form: Form) => Promise<unknown>;
  Fields: ComponentType<FormProps<Form>>;
}) {
  const { id = '' } = useParams();
  const valid = isValidId(id);
  // Coming from the list, the row is already in the list's cache entry and the form shows at once. A direct link asks
  // for that one record (`GET path/:id`, #356) instead of downloading the whole list. A list without `one` (the cover
  // letter screens) still finds its row in the list.
  const client = useQueryClient();
  const cachedList = valid ? client.getQueryData<unknown>(apiKey(list.path)) : undefined;
  const cached =
    cachedList === undefined
      ? undefined
      : list.rows(cachedList).find((row) => String(row.id) === id);
  const byId = list.one !== undefined;
  const one = useApiQuery<unknown>(apiKey(list.path, id), `${list.path}/${id}`, {
    enabled: valid && byId && cached === undefined,
  });
  const listed = useListQuery(list, { enabled: valid && !byId });
  const query = byId ? one : listed.query;
  const refresh = useRefreshList(list.path);
  const navigate = useNavigate();
  const listTo = useListReturn(paths.list);
  const item =
    cached ??
    (byId
      ? one.data === undefined
        ? undefined
        : list.one?.(one.data)
      : listed.rows?.find((row) => String(row.id) === id));
  const loading = valid && !item && query.isPending;
  const missing =
    valid &&
    !item &&
    (byId ? query.error instanceof RequestError && query.error.status === 404 : query.isSuccess);
  const onSubmit = async (form: Form) => {
    if (!item) return;
    await update(item, form);
    toast.success('Saved');
    await refresh();
    void navigate(listTo);
  };
  return (
    <section aria-labelledby="page-title" aria-busy={loading} className="flex flex-col gap-6">
      <PageHeader title={`Edit ${texts.noun}`} backTo={{ to: listTo, label: texts.backLabel }} />
      {/* Always mounted, so screen readers hear the text appear and go. */}
      <p role="status" className="sr-only">
        {loading ? `Loading ${texts.noun}` : ''}
      </p>
      {!valid ? <Notice notice={{ kind: 'error', text: invalidAddressText }} /> : null}
      {loading ? <SkeletonList rows={4} /> : null}
      {valid && query.isError && !item && !missing ? (
        <Notice
          notice={{
            kind: 'error',
            text: `Could not load ${texts.noun}. ${errorText(query.error)}`,
          }}
        />
      ) : null}
      {missing ? (
        <Notice
          notice={{
            kind: 'error',
            text: `${capitalized(texts.noun)} not found. It may already be deleted.`,
          }}
        />
      ) : null}
      {item ? (
        <Fields
          // A new id starts a fresh form instead of keeping the previous row's typing.
          key={item.id}
          initial={toForm(item)}
          submitLabel="Save"
          cancelTo={listTo}
          onSubmit={onSubmit}
        />
      ) : null}
    </section>
  );
}
