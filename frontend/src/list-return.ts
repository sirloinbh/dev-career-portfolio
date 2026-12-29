import { useLocation } from 'react-router';

// The way back from an edit or new page to the list as it was (#525): the list's search, filter, sort and tab live in
// its URL query, so the link to the page carries that query as history state, which a reload keeps too.

export type ListReturnState = { listSearch: string };

/** The list's address with the query it was left with; the bare address on a direct visit. */
export function useListReturn(listPath: string) {
  const state = useLocation().state as Partial<ListReturnState> | null;
  const search = state?.listSearch;
  return typeof search === 'string' && search.startsWith('?') ? `${listPath}${search}` : listPath;
}
