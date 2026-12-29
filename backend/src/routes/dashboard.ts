import type { Express } from 'express';
import type { Pool } from 'pg';

import { closesWithin, serviceTime } from '../deadline.js';

// Dashboard summary (#221): read-only. The windows are the recommended values on the card; the user's
// answer is recorded on #221 and the constants change here only.
const deadlineWindowDays = 14;
const expiryWindowDays = 90;
const recentLimit = 5;
// Postings (#443) are highlighted from today to the day after tomorrow, like the spreadsheet's red rows.
const postingWindowDays = 2;

// Upcoming interviews (#271) use the same window as the deadlines.
const interviewWindowDays = deadlineWindowDays;

export function registerDashboardRoutes(
  app: Express,
  pool: Pool,
  today: () => string,
  time: () => string = serviceTime,
) {
  app.get('/api/dashboard', async (_req, res) => {
    const date = today();
    const now = time();
    const [counts, deadlines, postings, interviews, expiries, recent] = await Promise.all([
      pool.query<Record<string, number>>(
        `SELECT
           (SELECT count(*)::int FROM educations) AS educations,
           (SELECT count(*)::int FROM careers) AS careers,
           (SELECT count(*)::int FROM projects) AS projects,
           (SELECT count(*)::int FROM skills) AS skills,
           (SELECT count(*)::int FROM certifications) AS certifications,
           (SELECT count(*)::int FROM applications) AS applications`,
      ),
      // Only a cover letter still being written has a deadline worth warning about. Due today counts (#83).
      pool.query(
        `SELECT id, company_name AS "companyName", position, deadline,
                to_char(deadline_time, 'HH24:MI') AS "deadlineTime"
         FROM applications
         WHERE status = 'drafting' AND ${closesWithin}
         ORDER BY deadline, deadline_time NULLS LAST, id`,
        [date, deadlineWindowDays, now],
      ),
      // Postings still being considered whose deadline closes from today to the day after tomorrow (#443).
      pool.query(
        `SELECT id, company_name AS "companyName", position, deadline,
                to_char(deadline_time, 'HH24:MI') AS "deadlineTime"
         FROM applications
         WHERE status = 'considering' AND ${closesWithin}
         ORDER BY deadline, deadline_time NULLS LAST, id`,
        [date, postingWindowDays, now],
      ),
      // Interviews of the day and later, by their day in the service time zone, soonest first (#271).
      // An application that has ended has no interview to prepare for (#540).
      pool.query(
        `SELECT i.id, a.id AS "applicationId", a.company_name AS "companyName", a.position, i.round,
                to_char(i.scheduled_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS date,
                to_char(i.scheduled_at AT TIME ZONE 'Asia/Seoul', 'HH24:MI') AS time
         FROM interviews i
         JOIN applications a ON a.id = i.application_id
         WHERE (i.scheduled_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN $1::date AND $1::date + $2::int
           AND a.status NOT IN ('rejected', 'withdrawn')
         ORDER BY i.scheduled_at, i.id`,
        [date, interviewWindowDays],
      ),
      // The expiry date itself still counts as valid, so it is in the window; a past date is not.
      pool.query(
        `SELECT id, name, issuer, expiry_date AS "expiryDate"
         FROM certifications
         WHERE expiry_date BETWEEN $1::date AND $1::date + $2::int
         ORDER BY expiry_date, id`,
        [date, expiryWindowDays],
      ),
      pool.query(
        `SELECT section, id, title, updated_at AS "updatedAt" FROM (
           SELECT 'educations' AS section, id, school AS title, updated_at FROM educations
           UNION ALL SELECT 'careers', id, company, updated_at FROM careers
           UNION ALL SELECT 'projects', id, name, updated_at FROM projects
           UNION ALL SELECT 'skills', id, name, updated_at FROM skills
           UNION ALL SELECT 'certifications', id, name, updated_at FROM certifications
           UNION ALL SELECT 'applications', id, company_name, updated_at FROM applications
         ) changed
         ORDER BY updated_at DESC, section, id DESC
         LIMIT $1`,
        [recentLimit],
      ),
    ]);
    res.json({
      today: date,
      windows: {
        deadlineDays: deadlineWindowDays,
        interviewDays: interviewWindowDays,
        postingDays: postingWindowDays,
        expiryDays: expiryWindowDays,
      },
      counts: counts.rows[0],
      upcomingDeadlines: deadlines.rows,
      closingPostings: postings.rows,
      upcomingInterviews: interviews.rows,
      expiringCertifications: expiries.rows,
      recentlyChanged: recent.rows,
    });
  });
}
