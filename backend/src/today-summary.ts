import { closesWithin } from './deadline.js';
import type { Db } from './routes/skills.js';

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a name, title or note a person wrote.
export type TodayFigures = {
  drafting: number;
  submitted: number;
  /** Past the submission and not ended: documents passed, an interview, an offer (#538). */
  inProgress: number;
  deadlineToday: number;
};

export function formatTodaySummary(date: string, f: TodayFigures) {
  const stages = [
    { label: 'Drafting', count: f.drafting },
    { label: 'Submitted', count: f.submitted },
    { label: 'In progress', count: f.inProgress },
  ].filter((stage) => stage.count > 0);
  const items = stages.map(({ label, count }) => ({ label, value: String(count) }));
  if (f.deadlineToday) items.push({ label: 'Deadline today', value: String(f.deadlineToday) });
  const empty = stages.length === 0;
  return {
    date,
    headline: empty
      ? 'No open applications'
      : stages.map(({ label, count }) => `${String(count)} ${label.toLowerCase()}`).join(', '),
    items,
    empty,
    // Today has its own page; `/` is the public Home page (docs/decisions/0002-public-home-page.md).
    path: '/today',
  };
}

/**
 * `time` (HH:MM) is given when `date` is the current day: a deadline whose time has passed then no longer counts (#522).
 * `considering` is a posting on the shortlist, not an application yet, so it is not counted.
 */
export async function todaySummary(db: Db, date: string, time: string | null = null) {
  const row = (
    await db.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'drafting')::int AS drafting,
              COUNT(*) FILTER (WHERE status = 'submitted')::int AS submitted,
              COUNT(*) FILTER (WHERE status IN ('document_passed', 'first_interview', 'second_interview', 'offer'))::int
                AS in_progress,
              COUNT(*) FILTER (WHERE status = 'drafting' AND ${closesWithin})::int AS deadline_today
       FROM applications`,
      [date, 0, time],
    )
  ).rows[0];
  return formatTodaySummary(date, {
    drafting: row.drafting,
    submitted: row.submitted,
    inProgress: row.in_progress,
    deadlineToday: row.deadline_today,
  });
}
