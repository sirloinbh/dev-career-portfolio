import { requestJson } from './lib/api';
import { listQuery } from './list-query';

// Search notes (#442 API): dated notes on how a posting list was gathered, with follow-ups that can be ticked off.
// The screen is in search-note.tsx. `date` is YYYY-MM-DD.

export type FollowUp = { id: number; text: string; done: boolean };

export type SearchNote = {
  id: number;
  date: string;
  title: string;
  body: string | null;
  followUps: FollowUp[];
};

/** A follow-up in the form: a saved one keeps its id, a new one has none. */
export type FollowUpDraft = { id?: number; text: string; done: boolean };

/** The form keeps every field as the text in its input. */
export type SearchNoteForm = {
  date: string;
  title: string;
  body: string;
  followUps: FollowUpDraft[];
};

export const emptySearchNoteForm = (today: string): SearchNoteForm => ({
  date: today,
  title: '',
  body: '',
  followUps: [],
});

export const toSearchNoteForm = (note: SearchNote): SearchNoteForm => ({
  date: note.date,
  title: note.title,
  body: note.body ?? '',
  followUps: note.followUps.map((item) => ({ ...item })),
});

/** The body the API takes: blank follow-up rows are dropped, the server explains the rest. */
export const toSearchNoteInput = (form: SearchNoteForm) => ({
  date: form.date,
  title: form.title.trim(),
  body: form.body.trim(),
  followUps: form.followUps
    .filter((item) => item.text.trim() !== '')
    .map((item) => ({
      ...(item.id === undefined ? {} : { id: item.id }),
      text: item.text.trim(),
      done: item.done,
    })),
});

/** How many follow-ups of a note are still open. */
export const openFollowUps = (note: Pick<SearchNote, 'followUps'>) =>
  note.followUps.filter((item) => !item.done).length;

const base = '/api/search-notes';

export const searchNoteList = listQuery(
  base,
  (body: { searchNotes: SearchNote[] }) => body.searchNotes,
);

export const searchNoteApi = {
  create: (input: ReturnType<typeof toSearchNoteInput>) =>
    requestJson<{ searchNote: SearchNote }>(base, { method: 'POST', body: input }),
  update: (id: number, input: ReturnType<typeof toSearchNoteInput>) =>
    requestJson<{ searchNote: SearchNote }>(`${base}/${String(id)}`, {
      method: 'PUT',
      body: input,
    }),
  tick: (id: number, followUpId: number, done: boolean) =>
    requestJson<{ searchNote: SearchNote }>(
      `${base}/${String(id)}/follow-ups/${String(followUpId)}`,
      { method: 'PATCH', body: { done } },
    ),
  remove: (id: number) => requestJson<undefined>(`${base}/${String(id)}`, { method: 'DELETE' }),
};
