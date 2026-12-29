import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Client, type Pool } from 'pg';

import { todaySummary } from '../src/today-summary.js';
import { lockApplications, testDatabaseUrl, withApi } from './helpers.js';
import { must } from './must.js';

const url = testDatabaseUrl();

// A fixed service date, so the window edges do not move with the real clock.
const today = '2026-11-16';

// Requires career_test with database/migrations applied. Skipped (not passed) without it.
test('the dashboard counts, windows and recent changes (#221)', { skip: !url }, async (t) => {
  await lockApplications(t);
  const client = new Client({ connectionString: url });
  await client.connect();
  // Hooks run in the order registered, so one hook rolls back and then closes the client.
  t.after(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });
  // Fixtures live in one transaction that is rolled back, and the table locks keep the other test
  // files (which run in parallel and empty these tables) out until then.
  await client.query('BEGIN');
  await client.query(
    `LOCK TABLE applications, certifications, educations, skills IN ACCESS EXCLUSIVE MODE`,
  );
  // careers and projects stay untouched (other test files own them), so only counts of the four
  // locked tables are exact and the recent-change fixtures use dates no other row can beat.
  for (const table of ['applications', 'certifications', 'educations', 'skills']) {
    await client.query(`DELETE FROM ${table}`);
  }

  const shim = {
    query: (...args: unknown[]) =>
      (client.query as (...a: unknown[]) => unknown).apply(client, args),
  } as unknown as Pool;
  await withApi(
    shim,
    async (call) => {
      const none = await call('/api/dashboard');
      assert.equal(none.status, 200);
      assert.equal(none.data['today'], today);
      assert.deepEqual(none.data['windows'], {
        deadlineDays: 14,
        interviewDays: 14,
        expiryDays: 90,
        postingDays: 2,
      });
      assert.deepEqual(none.data['upcomingDeadlines'], []);
      assert.deepEqual(none.data['expiringCertifications'], []);
      const empty = none.data['counts'] as Record<string, number>;
      for (const section of ['educations', 'skills', 'certifications', 'applications']) {
        assert.equal(empty[section], 0);
      }

      // Deadlines: 2026-11-16 + 14 days = 2026-11-30 is the last day inside the window.
      const application = (company: string, status: string, deadline: string | null) =>
        client.query(
          `INSERT INTO applications (company_name, status, deadline) VALUES ($1, $2, $3)`,
          [company, status, deadline],
        );
      await application('Past', 'drafting', '2026-11-15');
      await application('Today', 'drafting', '2026-11-16');
      await application('Edge', 'drafting', '2026-11-30');
      await application('Outside', 'drafting', '2026-12-01');
      await application('Sent', 'submitted', '2026-11-20');
      await application('Open', 'drafting', null);
      await application('Soon', 'drafting', '2026-11-18');
      await application('Rejected', 'rejected', null);
      await application('Withdrawn', 'withdrawn', null);

      // Interviews: the window is by day in Asia/Seoul, so midnight just after the start and 23:59 on the last day
      // count, and the minute before the start and the first minute after the end do not (#271).
      const owner = must(
        (
          await client.query<{ id: number }>(
            `SELECT id FROM applications WHERE company_name = 'Soon'`,
          )
        ).rows[0],
      ).id;
      const interview = (round: number, local: string) =>
        client.query(
          `INSERT INTO interviews (application_id, round, scheduled_at, format)
           VALUES ($1, $2, $3::timestamp AT TIME ZONE 'Asia/Seoul', 'video')`,
          [owner, round, local],
        );
      await interview(1, '2026-11-15 23:59');
      await interview(2, '2026-11-16 00:00');
      await interview(3, '2026-11-30 23:59');
      await interview(4, '2026-12-01 00:00');
      // Inside the window, but the application has ended (#540).
      await client.query(
        `INSERT INTO interviews (application_id, round, scheduled_at, format)
         SELECT id, 5, '2026-11-20 10:00'::timestamp AT TIME ZONE 'Asia/Seoul', 'video'
         FROM applications WHERE status IN ('rejected', 'withdrawn')`,
      );

      // Expiry: 2026-11-16 + 90 days = 2027-02-14.
      const certification = (name: string, expiry: string | null) =>
        client.query(
          `INSERT INTO certifications (name, issuer, acquired_date, expiry_date)
           VALUES ($1, '한국산업인력공단', '2020-01-01', $2)`,
          [name, expiry],
        );
      await certification('Expired', '2026-11-15');
      await certification('정보처리기사', '2026-11-16');
      await certification('Edge', '2027-02-14');
      await certification('Outside', '2027-02-15');
      await certification('Forever', null);
      await client.query(
        `INSERT INTO skills (name, category, proficiency) VALUES ('Go', 'language', 3)`,
      );
      await client.query(
        `INSERT INTO educations (school, degree, status, start_date)
         VALUES ('한국대학교', 'bachelor', 'enrolled', '2020-03-02')`,
      );

      const { data } = await call('/api/dashboard');
      const counts = data['counts'] as Record<string, number>;
      assert.deepEqual(
        [counts['educations'], counts['skills'], counts['certifications'], counts['applications']],
        [1, 1, 5, 9],
      );
      assert.equal(typeof counts['careers'], 'number');
      assert.equal(typeof counts['projects'], 'number');
      assert.deepEqual(
        (data['upcomingDeadlines'] as { companyName: string; deadline: string }[]).map((row) => [
          row.companyName,
          row.deadline,
        ]),
        [
          ['Today', '2026-11-16'],
          ['Soon', '2026-11-18'],
          ['Edge', '2026-11-30'],
        ],
      );
      assert.deepEqual(
        (data['upcomingInterviews'] as { round: number; date: string; time: string }[]).map(
          (row) => [row.round, row.date, row.time],
        ),
        [
          [2, '2026-11-16', '00:00'],
          [3, '2026-11-30', '23:59'],
        ],
      );
      assert.equal(
        must((data['upcomingInterviews'] as { companyName: string }[])[0]).companyName,
        'Soon',
      );
      assert.deepEqual(
        (data['expiringCertifications'] as { name: string; expiryDate: string }[]).map((row) => [
          row.name,
          row.expiryDate,
        ]),
        [
          ['정보처리기사', '2026-11-16'],
          ['Edge', '2027-02-14'],
        ],
      );

      // Newest change first, at most five; far-future timestamps keep other files' rows out of the way.
      await client.query(`UPDATE applications SET updated_at = '2099-01-01T00:00:00Z'`);
      await client.query(`UPDATE certifications SET updated_at = '2099-01-02T00:00:00Z'`);
      await client.query(`UPDATE skills SET updated_at = '2099-06-01T00:00:00Z'`);
      await client.query(`UPDATE educations SET updated_at = '2099-05-01T00:00:00Z'`);
      const recent = (await call('/api/dashboard')).data['recentlyChanged'] as {
        section: string;
        title: string;
      }[];
      assert.equal(recent.length, 5);
      assert.deepEqual(
        recent.slice(0, 2).map((row) => [row.section, row.title]),
        [
          ['skills', 'Go'],
          ['educations', '한국대학교'],
        ],
      );
    },
    { today: () => today },
  );
});

test(
  'postings closing soon: the exact deadline time decides, rolling ones never count (#443)',
  { skip: !url },
  async (t) => {
    await lockApplications(t);
    const client = new Client({ connectionString: url });
    await client.connect();
    t.after(async () => {
      await client.query('ROLLBACK');
      await client.end();
    });
    await client.query('BEGIN');
    await client.query('LOCK TABLE applications IN ACCESS EXCLUSIVE MODE');
    await client.query('DELETE FROM applications');
    const shim = {
      query: (...args: unknown[]) =>
        (client.query as (...a: unknown[]) => unknown).apply(client, args),
    } as unknown as Pool;

    const posting = (
      company: string,
      options: { status?: string; kind?: string; deadline?: string | null; time?: string | null },
    ) =>
      client.query(
        `INSERT INTO applications (company_name, status, deadline_kind, deadline, deadline_time)
       VALUES ($1, $2, $3, $4, $5)`,
        [
          company,
          options.status ?? 'considering',
          options.kind ?? 'date',
          options.deadline ?? null,
          options.time ?? null,
        ],
      );
    // Today is 2026-11-16 and it is 10:00 in Seoul.
    await posting('Yesterday', { deadline: '2026-11-15' });
    await posting('Midnight today', { deadline: '2026-11-16', time: '00:00' });
    await posting('Today earlier', { deadline: '2026-11-16', time: '09:00' });
    await posting('Today now', { deadline: '2026-11-16', time: '10:00' });
    await posting('Today later', { deadline: '2026-11-16', time: '18:00' });
    await posting('Today no time', { deadline: '2026-11-16' });
    await posting('Tomorrow midnight', { deadline: '2026-11-17', time: '00:00' });
    await posting('Day after tomorrow', { deadline: '2026-11-18', time: '12:00' });
    await posting('Third midnight', { deadline: '2026-11-19', time: '00:00' });
    await posting('Three days', { deadline: '2026-11-19', time: '09:00' });
    await posting('Rolling', { kind: 'rolling' });
    await posting('Check', { kind: 'check_posting' });
    await posting('Applied', { status: 'drafting', deadline: '2026-11-17' });

    await withApi(
      shim,
      async (call) => {
        const { data } = await call('/api/dashboard');
        assert.deepEqual(
          (data['closingPostings'] as { companyName: string }[]).map((row) => row.companyName),
          [
            'Today later',
            'Today no time',
            'Tomorrow midnight',
            'Day after tomorrow',
            'Third midnight',
          ],
        );
        const first = (data['closingPostings'] as { deadlineTime: string | null }[])[0];
        assert.equal(first?.deadlineTime, '18:00');

        // The same postings as drafts follow the same rule in the 14-day window, and in today_summary (#522).
        await client.query(`UPDATE applications SET status = 'drafting'`);
        const drafts = (await call('/api/dashboard')).data['upcomingDeadlines'] as {
          companyName: string;
          deadlineTime: string | null;
        }[];
        assert.deepEqual(
          drafts.map((row) => [row.companyName, row.deadlineTime]),
          [
            ['Today later', '18:00'],
            ['Today no time', null],
            ['Tomorrow midnight', '00:00'],
            ['Applied', null],
            ['Day after tomorrow', '12:00'],
            ['Third midnight', '00:00'],
            ['Three days', '09:00'],
          ],
        );
        const dueOn = async (date: string, time: string | null) =>
          (await todaySummary(shim, date, time)).items.find((i) => i.label === 'Deadline today')
            ?.value;
        // Today later, Today no time and Tomorrow midnight; without a time of day the two morning ones count too.
        assert.equal(await dueOn('2026-11-16', '10:00'), '3');
        assert.equal(await dueOn('2026-11-16', null), '5');
        // Only Applied: the 11-17 00:00 one closed at the end of 11-16.
        assert.equal(await dueOn('2026-11-17', null), '1');

        // today_summary counts every stage that is still going, and no shortlist or ended row (#538).
        await client.query('DELETE FROM applications');
        const stages =
          'considering drafting submitted document_passed first_interview second_interview offer';
        for (const status of `${stages} rejected withdrawn`.split(' ')) {
          await posting(status, { status });
        }
        const summary = () => todaySummary(shim, '2026-11-16', '10:00');
        assert.equal((await summary()).headline, '1 drafting, 1 submitted, 4 in progress');
        await client.query(`DELETE FROM applications WHERE status IN ('drafting', 'submitted')`);
        assert.deepEqual(
          [(await summary()).headline, (await summary()).empty],
          ['4 in progress', false],
        );
        await client.query(
          `DELETE FROM applications WHERE status NOT IN ('considering', 'rejected', 'withdrawn')`,
        );
        assert.equal((await summary()).empty, true);
      },
      { today: () => '2026-11-16', time: () => '10:00' },
    );
  },
);
