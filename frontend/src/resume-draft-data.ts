import { requestJson } from './lib/api';
import { apiKey, useApiQuery } from './lib/query';
import type { Feedback } from './ui-local/response-feedback';

// The saved AI draft of an application form (#304): API calls. The editor is in resume-draft-editor.tsx.

/** `feedback` is the owner's mark on the answer (#368); missing or null means none was given. */
export type ResumeDraftBlock = {
  question: string;
  answer: string;
  aiWritten: boolean;
  feedback?: Feedback | null;
};
export type SavedResumeDraftBlock = ResumeDraftBlock & { updatedAt: string };

/** The server's limits (the cover letter ones). */
export const maxDraftBlocks = 10;
export const maxDraftAnswer = 5000;

export const resumeDraftPath = (formId: number) => `/api/application-forms/${String(formId)}/draft`;

export const resumeDraftApi = {
  save: (formId: number, blocks: ResumeDraftBlock[]) =>
    requestJson<{ blocks: SavedResumeDraftBlock[] }>(resumeDraftPath(formId), {
      method: 'PUT',
      body: { blocks },
    }),
  remove: (formId: number) => requestJson<undefined>(resumeDraftPath(formId), { method: 'DELETE' }),
};

export function useResumeDraft(formId: number) {
  return useApiQuery<{ blocks: SavedResumeDraftBlock[] }>(
    apiKey(resumeDraftPath(formId)),
    resumeDraftPath(formId),
  );
}

/** True when the blocks differ from what is saved (or nothing is saved yet). */
export function isDirty(
  blocks: readonly ResumeDraftBlock[],
  saved: readonly ResumeDraftBlock[] | undefined,
) {
  if (!saved) return true;
  return (
    blocks.length !== saved.length ||
    blocks.some(
      (b, i) =>
        b.question !== saved[i]?.question ||
        b.answer !== saved[i]?.answer ||
        b.aiWritten !== saved[i]?.aiWritten ||
        (b.feedback ?? null) !== (saved[i]?.feedback ?? null),
    )
  );
}
