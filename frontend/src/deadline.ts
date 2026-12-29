import type { Application } from './application-data';
import { formatDate, serviceToday } from './lib/format';
import { daysUntil } from './service-date';

// The one deadline rule for postings and drafts (#443, #522): the exact deadline time decides. The same rule in SQL is
// in backend/src/deadline.ts.

/** Days from the highlight window's start: a posting is marked from today to the day after tomorrow (#443). */
const closingWindowDays = 2;

/** The time of day now in Asia/Seoul as HH:MM, the clock the deadline times are read on. */
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const serviceTime = (now = new Date()) => timeFormat.format(now);

export type Deadline = Pick<Application, 'deadline' | 'deadlineTime'> & {
  deadlineKind?: string | undefined;
};

/** "Dec 20, 2026 · 18:30", "Dec 20, 2026", "Rolling", "Check posting" or "No deadline". */
export function deadlineDayText(row: Deadline) {
  const kind = row.deadlineKind ?? 'date';
  if (kind === 'rolling') return 'Rolling';
  if (kind === 'check_posting') return 'Check posting';
  if (row.deadline === null) return 'No deadline';
  const day = formatDate(row.deadline);
  return row.deadlineTime ? `${day} · ${row.deadlineTime}` : day;
}

/**
 * Days until the deadline closes, counted on the day it closes: a deadline at 00:00 closes at the end of the day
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
