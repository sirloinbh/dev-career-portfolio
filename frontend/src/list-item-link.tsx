import { Link, type LinkProps, useLocation } from 'react-router';

import type { ListReturnState } from './list-return';

/** A link from a list to a page that comes back to it (Add, Edit): it carries the list's query (#525). */
export function ListItemLink(props: Omit<LinkProps, 'state'>) {
  const { search } = useLocation();
  return <Link {...props} state={{ listSearch: search } satisfies ListReturnState} />;
}
