import { requestJson } from './lib/api';

// What a job posting asks for, per application (#459 API). The screen is in tailor.tsx.

export type TailorKey = 'requirements' | 'preferred' | 'duties';

export const tailorSections: { key: TailorKey; title: string; singular: string }[] = [
  { key: 'requirements', title: 'Requirements', singular: 'requirement' },
  { key: 'preferred', title: 'Preferred qualifications', singular: 'preferred item' },
  { key: 'duties', title: 'Duties', singular: 'duty' },
];

export type TailorLists = Record<TailorKey, string[]>;

export type TailorSource = 'fetched' | 'pasted';

export type TailorRecord = TailorLists & {
  source: TailorSource;
  postingText: string;
  fetchedAt: string;
};

export type TailoringAnswer = {
  postingUrl: string | null;
  tailoring: (TailorRecord & { updatedAt: string }) | null;
};

export const emptyLists = (): TailorLists => ({ requirements: [], preferred: [], duties: [] });

/** The lists the API takes: blank rows are dropped, the server checks the rest. */
export const cleanLists = (lists: TailorLists): TailorLists => ({
  requirements: lists.requirements.map((item) => item.trim()).filter(Boolean),
  preferred: lists.preferred.map((item) => item.trim()).filter(Boolean),
  duties: lists.duties.map((item) => item.trim()).filter(Boolean),
});

/** True when both hold the same items in the same order. */
export const sameLists = (a: TailorLists, b: TailorLists) =>
  tailorSections.every(
    ({ key }) => a[key].length === b[key].length && a[key].every((item, i) => item === b[key][i]),
  );

/** Moves an item one place up (-1) or down (1); at an end the list stays as it is. */
export function moveItem(items: string[], index: number, step: -1 | 1): string[] {
  const target = index + step;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved as string);
  return next;
}

export const tailoringPath = (applicationId: string) =>
  `/api/applications/${applicationId}/tailoring`;

export const tailorApi = {
  read: (applicationId: string, text?: string) =>
    requestJson<TailorLists & { source: TailorSource; postingText: string; fetchedAt: string }>(
      `${tailoringPath(applicationId)}/read`,
      { method: 'POST', body: text === undefined ? {} : { text } },
    ),
  save: (applicationId: string, record: TailorRecord) =>
    requestJson<TailoringAnswer>(tailoringPath(applicationId), {
      method: 'PUT',
      body: {
        source: record.source,
        postingText: record.postingText,
        fetchedAt: record.fetchedAt,
        ...cleanLists(record),
      },
    }),
};
