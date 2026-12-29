import { closesWithin } from './deadline.js';
import type { Db } from './routes/skills.js';

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a name, title or note a person wrote.
export type TodayFigures = { drafting: number; submitted: number; deadlineToday: number };

export function formatTodaySummary(date: string, f: TodayFigures) {
  const empty = f.drafting === 0 && f.submitted === 0;
  const items: { label: string; value: string }[] = [];
  if (f.drafting) items.push({ label: 'Drafting', value: String(f.drafting) });
  if (f.submitted) items.push({ label: 'Submitted', value: String(f.submitted) });
  if (f.deadlineToday) items.push({ label: 'Deadline today', value: String(f.deadlineToday) });
  return {
    date,
    headline: empty ? 'No open applications' : `${f.drafting} drafting, ${f.submitted} submitted`,
    items,
    empty,
    path: '/',
  };
}

/** `time` (HH:MM) is given when `date` is the current day: a deadline whose time has passed then no longer counts (#522). */
export async function todaySummary(db: Db, date: string, time: string | null = null) {
  const row = (
    await db.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'drafting')::int AS drafting,
              COUNT(*) FILTER (WHERE status = 'submitted')::int AS submitted,
              COUNT(*) FILTER (WHERE status = 'drafting' AND ${closesWithin})::int AS deadline_today
       FROM applications`,
      [date, 0, time],
    )
  ).rows[0];
  return formatTodaySummary(date, {
    drafting: row.drafting,
    submitted: row.submitted,
    deadlineToday: row.deadline_today,
  });
}
