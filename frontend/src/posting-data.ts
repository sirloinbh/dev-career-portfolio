import {
  type Application,
  applicationList,
  type ApplicationPaths,
  companySizeLabels,
} from './application-data';
import { formatDate } from './lib/format';
import { listQuery } from './list-query';
import { byText, type ListTools } from './list-view';

// The Postings screen (#441): the applications still in the first stage, `considering`, shown as the shortlist. They
// are rows of the same `/api/applications` list, so the screen shares its cache entry with the application list.

const isPosting = (row: Pick<Application, 'status'>) => row.status === 'considering';

/** The `considering` applications; the Edit screen reads the whole list, so a posting that moved on still opens. */
export const postingList = listQuery(
  applicationList.path,
  (body: { applications: Application[] }) => body.applications.filter(isPosting),
  applicationList.one as (body: { application: Application }) => Application,
);

/** The addresses of the postings screens; questions and the question editor stay the application ones. */
export type PostingPaths = ApplicationPaths;

/** The sheets of the shortlist spreadsheet: the watch list first, then the company sizes. */
export const postingTabs = [
  { id: 'all', label: 'All' },
  { id: 'watch', label: 'Watch' },
  { id: 'large', label: companySizeLabels.large },
  { id: 'mid_sized', label: companySizeLabels.mid_sized },
  { id: 'small', label: companySizeLabels.small },
] as const;
export type PostingTabId = (typeof postingTabs)[number]['id'];

/** The tab a posting belongs to: a watched company is on the watch tab whatever its size; unknown size sits with small. */
export function tabOf(row: Application): Exclude<PostingTabId, 'all'> {
  if (row.watch) return 'watch';
  const size = row.companySize ?? 'unknown';
  return size === 'large' || size === 'mid_sized' ? size : 'small';
}

export const inTab = (row: Application, tab: PostingTabId) => tab === 'all' || tabOf(row) === tab;

/** "Dec 20, 2026 · 18:30", "Dec 20, 2026", "Rolling", "Check posting" or "No deadline". */
export function postingDeadlineText(row: Application) {
  const kind = row.deadlineKind ?? 'date';
  if (kind === 'rolling') return 'Rolling';
  if (kind === 'check_posting') return 'Check posting';
  if (row.deadline === null) return 'No deadline';
  const day = formatDate(row.deadline);
  return row.deadlineTime ? `${day} · ${row.deadlineTime}` : day;
}

/** Dated deadlines first, soonest first, then rolling, then check posting, then no deadline at all. */
function deadlineRank(row: Application) {
  const kind = row.deadlineKind ?? 'date';
  if (kind === 'rolling') return 1;
  if (kind === 'check_posting') return 2;
  return row.deadline === null ? 3 : 0;
}

export function byDeadline(a: Application, b: Application) {
  const rank = deadlineRank(a) - deadlineRank(b);
  if (rank !== 0) return rank;
  if (a.deadline === null || b.deadline === null) return 0;
  return (
    a.deadline.localeCompare(b.deadline) ||
    (a.deadlineTime ?? '').localeCompare(b.deadlineTime ?? '')
  );
}

const fitOrder = ['high', 'medium', 'low_to_medium', 'entry_level', 'unverified'];
const byFit = (a: Application, b: Application) => {
  const rank = (row: Application) => {
    const at = row.fit ? fitOrder.indexOf(row.fit) : -1;
    return at === -1 ? fitOrder.length : at;
  };
  return rank(a) - rank(b);
};

/** "5,000-7,000 (10k KRW)"-style text: what the posting says, else the range in 10,000 KRW units. */
export function salaryText(row: Application) {
  if (row.salary) return row.salary;
  const { salaryMin: min, salaryMax: max } = row;
  if (min != null && max != null)
    return `${min.toLocaleString('en-US')}-${max.toLocaleString('en-US')}`;
  if (min != null) return `${min.toLocaleString('en-US')}+`;
  if (max != null) return `Up to ${max.toLocaleString('en-US')}`;
  return null;
}

export const postingTools: ListTools<Application> = {
  searchText: (row) => [
    row.companyName,
    row.companyGroup,
    row.companyKind,
    row.position,
    row.experience,
    row.duties,
    row.location,
    row.memo,
    ...(row.technologies ?? []),
  ],
  sorts: [
    { value: 'deadline', label: 'Deadline soonest first', compare: byDeadline },
    {
      value: 'company',
      label: 'Company A to Z',
      compare: (a, b) => byText(a.companyName, b.companyName),
    },
    { value: 'fit', label: 'Best fit first', compare: byFit },
  ],
};
