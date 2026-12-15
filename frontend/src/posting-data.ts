import {
  type Application,
  applicationList,
  type ApplicationPaths,
  companySizeLabels,
} from './application-data';
import { formatDate, serviceToday } from './lib/format';
import { listQuery } from './list-query';
import { byText, type ListTools } from './list-view';
import { daysUntil } from './service-date';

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

/** Days from the highlight window's start: a posting is marked from today to the day after tomorrow (#443). */
const closingWindowDays = 2;

/** The time of day now in Asia/Seoul as HH:MM, the clock the deadline times are read on. */
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const serviceTime = (now = new Date()) => timeFormat.format(now);

// A sort compares rows many times; the day and time are read once a second, not once per comparison.
let clockAt = 0;
let clock = { today: '', time: '' };
function currentClock() {
  const now = Date.now();
  if (Math.abs(now - clockAt) >= 1000 || clock.today === '') {
    clockAt = now;
    clock = { today: serviceToday(new Date(now)), time: serviceTime(new Date(now)) };
  }
  return clock;
}

type Deadline = Pick<Application, 'deadline' | 'deadlineTime'> & {
  deadlineKind?: string | undefined;
};

/**
 * Days until the posting closes, counted on the day it closes: a deadline at 00:00 closes at the end of the day
 * before, so a 12/31 00:00 deadline is 0 days away on 12/30. Null when there is no dated deadline.
 */
export function closingDays(row: Deadline, today: string) {
  if ((row.deadlineKind ?? 'date') !== 'date' || row.deadline === null) return null;
  return daysUntil(row.deadline, today) - (row.deadlineTime === '00:00' ? 1 : 0);
}

/**
 * `closed` once the exact deadline has passed, `soon` while it closes from today to the day after tomorrow, `open`
 * further out, `none` without a dated deadline. A day without a time stays open for the whole day (#443).
 */
export function closingState(
  row: Deadline,
  today = serviceToday(),
  time = serviceTime(),
): 'closed' | 'soon' | 'open' | 'none' {
  const days = closingDays(row, today);
  if (days === null) return 'none';
  const reached =
    days === 0 &&
    row.deadlineTime !== null &&
    row.deadlineTime !== undefined &&
    row.deadlineTime !== '00:00' &&
    row.deadlineTime <= time;
  if (days < 0 || reached) return 'closed';
  return days <= closingWindowDays ? 'soon' : 'open';
}

/** Dated deadlines first, soonest first, then rolling, then check posting, then no deadline, then closed ones. */
function deadlineRank(row: Application, closed: boolean) {
  if (closed) return 4;
  const kind = row.deadlineKind ?? 'date';
  if (kind === 'rolling') return 1;
  if (kind === 'check_posting') return 2;
  return row.deadline === null ? 3 : 0;
}

export function byDeadline(a: Application, b: Application) {
  // Closed postings go to the end (#443); the clock is read once per compare pair.
  const { today, time } = currentClock();
  const rank =
    deadlineRank(a, closingState(a, today, time) === 'closed') -
    deadlineRank(b, closingState(b, today, time) === 'closed');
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
