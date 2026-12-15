import { useState } from 'react';

import { RetryButton } from './components/load-state/load-state';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Checkbox } from './components/ui/checkbox';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { Textarea } from './components/ui/textarea';
import { formatDate, serviceToday } from './lib/format';
import { AddIcon, CloseIcon, DayLogIcon, DeleteIcon, EditIcon } from './lib/icons';
import { useListQuery, useRefreshList } from './list-query';
import {
  emptySearchNoteForm,
  openFollowUps,
  type SearchNote,
  searchNoteApi,
  type SearchNoteForm,
  searchNoteList,
  toSearchNoteForm,
  toSearchNoteInput,
} from './search-note-data';

// The search notes (#442): dated notes on how a posting list was gathered, with follow-ups to tick off.
// Added, edited and deleted in place, newest first.

type Message = { kind: 'status' | 'error'; text: string };

const failText = (error: unknown) => (error instanceof Error ? error.message : 'Could not save');

export function SearchNotesScreen() {
  const { query, rows } = useListQuery(searchNoteList);
  const refresh = useRefreshList(searchNoteList.path);
  const [form, setForm] = useState<SearchNoteForm>(() => emptySearchNoteForm(serviceToday()));
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | undefined>();

  const reset = () => {
    setEditing(null);
    setForm(emptySearchNoteForm(serviceToday()));
  };
  const fail = (error: unknown) => setMessage({ kind: 'error', text: failText(error) });
  const set = (patch: Partial<SearchNoteForm>) => setForm((current) => ({ ...current, ...patch }));
  const setFollowUp = (index: number, text: string) =>
    set({
      followUps: form.followUps.map((item, at) => (at === index ? { ...item, text } : item)),
    });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const input = toSearchNoteInput(form);
      if (editing === null) await searchNoteApi.create(input);
      else await searchNoteApi.update(editing, input);
      await refresh();
      setMessage({ kind: 'status', text: editing === null ? 'Note added.' : 'Note saved.' });
      reset();
    } catch (error) {
      fail(error);
    } finally {
      setSaving(false);
    }
  }

  async function tick(note: SearchNote, followUpId: number, done: boolean) {
    try {
      await searchNoteApi.tick(note.id, followUpId, done);
      await refresh();
    } catch (error) {
      fail(error);
    }
  }

  async function remove(note: SearchNote) {
    try {
      await searchNoteApi.remove(note.id);
      if (editing === note.id) reset();
      await refresh();
      setMessage({ kind: 'status', text: 'Note deleted.' });
    } catch (error) {
      fail(error);
      throw error;
    }
  }

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Search notes" />
      <Notice notice={message} />
      <form
        aria-label={editing === null ? 'Add a note' : 'Edit the note'}
        // The server checks the input and answers in English; the browser's own message would hide it.
        noValidate
        className="flex flex-col gap-4 rounded-xl border p-4"
        onSubmit={(event) => void save(event)}
      >
        <div className="grid gap-4 md:grid-cols-[12rem_1fr]">
          <div className="flex flex-col gap-2">
            <Label htmlFor="search-note-date">Date</Label>
            <Input
              id="search-note-date"
              type="date"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="search-note-title">Title</Label>
            <Input
              id="search-note-title"
              value={form.title}
              maxLength={120}
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="search-note-body">Note</Label>
          <Textarea
            id="search-note-body"
            rows={5}
            value={form.body}
            limit={10_000}
            onChange={(e) => set({ body: e.target.value })}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-body-sm font-medium">Follow-ups</legend>
          {form.followUps.map((item, index) => (
            <div key={item.id ?? `new-${String(index)}`} className="flex items-center gap-2">
              <Input
                aria-label={`Follow-up ${String(index + 1)}`}
                value={item.text}
                maxLength={300}
                onChange={(e) => setFollowUp(index, e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Remove follow-up ${String(index + 1)}`}
                onClick={() => set({ followUps: form.followUps.filter((_, at) => at !== index) })}
              >
                <CloseIcon aria-hidden />
              </Button>
            </div>
          ))}
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => set({ followUps: [...form.followUps, { text: '', done: false }] })}
            >
              <AddIcon aria-hidden />
              Add follow-up
            </Button>
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}>
            <AddIcon aria-hidden />
            {editing === null ? 'Add note' : 'Save note'}
          </Button>
          {editing === null ? null : (
            <Button type="button" variant="outline" onClick={reset}>
              Cancel
            </Button>
          )}
        </div>
      </form>
      {query.isError && rows === undefined ? (
        <div className="flex flex-col gap-2">
          <Notice notice={{ kind: 'error', text: 'Could not load the notes.' }} />
          <div>
            <RetryButton onRetry={() => void query.refetch()} pending={query.isFetching} />
          </div>
        </div>
      ) : rows === undefined ? (
        <SkeletonList rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<DayLogIcon />} title="No notes yet" />
      ) : (
        <ul aria-label="Notes" className="flex flex-col gap-3">
          {rows.map((note) => {
            const open = openFollowUps(note);
            return (
              <li key={note.id} className="flex flex-col gap-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-body-sm font-semibold wrap-anywhere break-keep">
                      {note.title}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      {formatDate(note.date)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {open > 0 ? <Badge variant="secondary">{open} to do</Badge> : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Edit ${note.title}`}
                      onClick={() => {
                        setEditing(note.id);
                        setForm(toSearchNoteForm(note));
                        setMessage(undefined);
                      }}
                    >
                      <EditIcon aria-hidden />
                      Edit
                    </Button>
                    <ConfirmDialog
                      title="Delete this note?"
                      description={
                        <span className="break-keep">
                          &apos;{note.title}&apos; and its follow-ups will be deleted. This cannot
                          be undone.
                        </span>
                      }
                      onConfirm={() => remove(note)}
                      trigger={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${note.title}`}
                        >
                          <DeleteIcon aria-hidden />
                          Delete
                        </Button>
                      }
                    />
                  </div>
                </div>
                {note.body ? (
                  <p className="text-body-sm wrap-anywhere whitespace-pre-wrap">{note.body}</p>
                ) : null}
                {note.followUps.length > 0 ? (
                  <ul aria-label={`Follow-ups of ${note.title}`} className="flex flex-col gap-2">
                    {note.followUps.map((item) => (
                      <li key={item.id} className="flex items-center gap-3">
                        <Checkbox
                          id={`follow-up-${String(item.id)}`}
                          checked={item.done}
                          onCheckedChange={(checked) => void tick(note, item.id, checked === true)}
                        />
                        <Label
                          htmlFor={`follow-up-${String(item.id)}`}
                          className={item.done ? 'text-muted-foreground line-through' : undefined}
                        >
                          {item.text}
                        </Label>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
