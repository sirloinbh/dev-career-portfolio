import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { applicationList } from './application-data';
import type { Experience } from './career-data';
import { BarChart } from './components/chart/chart';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { EmptyState } from './components/ui/empty-state';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SegmentedControl } from './components/ui/segmented-control';
import { SkeletonList } from './components/ui/skeleton';
import {
  activeApplications,
  type Dashboard,
  type DashboardSection,
  dashboardSections,
  dateWithCountdown,
  deadlinesWithin,
  itemCountText,
  sectionLabels,
  skillCategoryStats,
  statusSlices,
  topSkills,
} from './dashboard-data';
import { monthsText } from './experience';
import { type Health, healthText } from './health';
import { formatDate, serviceToday } from './lib/format';
import { noticeOf } from './lib/notice-of';
import { apiKey, useApiQuery } from './lib/query';
import { useListQuery } from './list-query';
import { closingDays } from './posting-data';
import { daysUntil } from './service-date';
import { maxProficiency, skillList } from './skill-data';
import { DashboardGrid } from './ui-local/dashboard-layout';
import { DonutChart } from './ui-local/donut-chart';
import { KpiCard } from './ui-local/kpi-card';
import { RadarChart } from './ui-local/radar-chart';

export type DashboardPaths = Record<DashboardSection, string> & { postings: string };

function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = `dashboard-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <Card aria-labelledby={id} role="region" className="gap-3 p-4">
      <CardHeader className="p-0">
        <CardTitle id={id} className="text-body font-semibold" asHeading="h2">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">{children}</CardContent>
    </Card>
  );
}

const emptyText = (text: string) => <p className="text-body-sm text-muted-foreground">{text}</p>;

/** Key numbers, the status donut and the skill charts (#366). Each part waits for its own list and says so if it fails. */
function Insights({
  paths,
  today,
  deadlineDays,
}: {
  paths: DashboardPaths;
  today: string;
  deadlineDays: number;
}) {
  const applications = useListQuery(applicationList);
  const skills = useListQuery(skillList);
  const careers = useApiQuery<{ experience: Experience }>(apiKey('/api/careers'), '/api/careers');
  const [skillView, setSkillView] = useState<'bars' | 'radar'>('bars');
  const rows = applications.rows;
  const skillRows = skills.rows;
  const experience = careers.data?.experience;
  const stats = skillRows ? skillCategoryStats(skillRows) : [];
  const top = skillRows ? topSkills(skillRows, 6) : [];
  const failed = [applications.query, skills.query, careers].some((q) => q.isError);
  return (
    <>
      <Notice notice={noticeOf(failed ? 'Some charts could not be loaded.' : null)} />
      <DashboardGrid kind="kpi" label="Key numbers">
        <KpiCard
          label="Active applications"
          value={rows ? String(activeApplications(rows).length) : '–'}
          unit="open"
          note="Everything except rejected or withdrawn"
          to={paths.applications}
        />
        <KpiCard
          label="Deadlines"
          value={rows ? String(deadlinesWithin(rows, today, deadlineDays).length) : '–'}
          unit={`in ${String(deadlineDays)} days`}
          note="Drafts due soon"
          to={paths.applications}
        />
        <KpiCard
          label="Work experience"
          value={experience ? monthsText(experience.workMonths) : '–'}
          note={
            experience
              ? `Internships: ${monthsText(experience.internMonths)}`
              : careers.isError
                ? 'Not available'
                : 'Loading'
          }
          to={paths.careers}
        />
      </DashboardGrid>
      <DashboardGrid kind="panels">
        <Block title="Applications by status">
          {rows ? (
            <DonutChart
              title="Applications per status"
              valueLabel="Applications"
              slices={statusSlices(rows)}
            />
          ) : (
            emptyText(applications.query.isError ? 'Not available' : 'Loading')
          )}
        </Block>
        <Block title="Skills">
          {skillRows ? (
            <div className="flex flex-col gap-3">
              <SegmentedControl
                label="Skill chart"
                value={skillView}
                onValueChange={setSkillView}
                options={[
                  { value: 'bars', label: 'By category' },
                  { value: 'radar', label: 'Top skills' },
                ]}
              />
              {skillView === 'bars' ? (
                <>
                  <BarChart
                    title="Average proficiency by category (1 to 5)"
                    valueLabel="Proficiency"
                    data={stats.map((s) => ({ label: s.label, value: s.proficiency }))}
                  />
                  <BarChart
                    title="Average months used by category"
                    valueLabel="Months"
                    data={stats.map((s) => ({ label: s.label, value: s.usedMonths }))}
                  />
                </>
              ) : (
                <RadarChart
                  title="Proficiency of the top skills"
                  valueLabel="Proficiency"
                  max={maxProficiency}
                  data={top.map((s) => ({ label: s.name, value: s.proficiency }))}
                />
              )}
            </div>
          ) : (
            emptyText(skills.query.isError ? 'Not available' : 'Loading')
          )}
        </Block>
      </DashboardGrid>
    </>
  );
}

export function DashboardScreen({ paths, health }: { paths: DashboardPaths; health: Health }) {
  const query = useApiQuery<Dashboard>(apiKey('/api/dashboard'), '/api/dashboard');
  const data = query.data;
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Dashboard" />
      <p
        role={health.state === 'error' ? 'alert' : 'status'}
        className={
          health.state === 'error'
            ? 'text-body-sm text-destructive'
            : 'text-caption text-muted-foreground'
        }
      >
        {healthText(health)}
      </p>
      {query.isPending ? <SkeletonList rows={3} /> : null}
      <Notice notice={noticeOf(query.isError ? query.error.message : null)} />
      {data ? (
        <>
          <Insights paths={paths} today={data.today} deadlineDays={7} />
          <ul
            aria-label="Items per section"
            className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
          >
            {dashboardSections.map((section) => (
              <li key={section}>
                <Link
                  to={paths[section]}
                  className="flex h-full flex-col gap-1 rounded-xl border p-4 hover:bg-muted"
                >
                  <span className="text-caption text-muted-foreground">
                    {sectionLabels[section]}
                  </span>
                  <span className="text-body font-semibold">
                    {itemCountText(data.counts[section])}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="grid gap-4 md:grid-cols-2">
            <Block title="Upcoming deadlines">
              {data.upcomingDeadlines.length === 0 ? (
                emptyText(`No deadlines in the next ${String(data.windows.deadlineDays)} days`)
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.upcomingDeadlines.map((row) => (
                    <li key={row.id}>
                      <Link
                        to={paths.applications}
                        className="flex flex-col underline-offset-4 hover:underline"
                      >
                        <span className="text-body wrap-anywhere break-keep">
                          {row.companyName}
                          {row.position ? ` · ${row.position}` : ''}
                        </span>
                        <span className="text-body-sm text-muted-foreground">
                          {dateWithCountdown(row.deadline, daysUntil(row.deadline, data.today))}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="Postings closing soon">
              {data.closingPostings.length === 0 ? (
                emptyText(`No postings close in the next ${String(data.windows.postingDays)} days`)
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.closingPostings.map((row) => (
                    <li key={row.id}>
                      <Link
                        to={paths.postings}
                        className="flex flex-col underline-offset-4 hover:underline"
                      >
                        <span className="text-body wrap-anywhere break-keep">
                          {row.companyName}
                          {row.position ? ` · ${row.position}` : ''}
                        </span>
                        <span className="text-body-sm text-muted-foreground">
                          {`${dateWithCountdown(row.deadline, closingDays(row, data.today) ?? 0)}${row.deadlineTime ? ` · ${row.deadlineTime}` : ''}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="Upcoming interviews">
              {data.upcomingInterviews.length === 0 ? (
                emptyText(`No interviews in the next ${String(data.windows.interviewDays)} days`)
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.upcomingInterviews.map((row) => (
                    <li key={row.id}>
                      <Link
                        to={`${paths.applications}/${String(row.applicationId)}`}
                        className="flex flex-col underline-offset-4 hover:underline"
                      >
                        <span className="text-body wrap-anywhere break-keep">
                          {row.companyName} · Round {row.round}
                        </span>
                        <span className="text-body-sm text-muted-foreground">
                          {`${dateWithCountdown(row.date, daysUntil(row.date, data.today))} · ${row.time}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="Expiring certifications">
              {data.expiringCertifications.length === 0 ? (
                emptyText(
                  `No certifications expire in the next ${String(data.windows.expiryDays)} days`,
                )
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.expiringCertifications.map((row) => (
                    <li key={row.id}>
                      <Link
                        to={paths.certifications}
                        className="flex flex-col underline-offset-4 hover:underline"
                      >
                        <span className="text-body wrap-anywhere break-keep">{row.name}</span>
                        <span className="text-body-sm text-muted-foreground">
                          {`Expires ${dateWithCountdown(row.expiryDate, daysUntil(row.expiryDate, data.today))}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="Recently changed">
              {data.recentlyChanged.length === 0 ? (
                emptyText('Nothing has been added yet')
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.recentlyChanged.map((row) => (
                    <li key={`${row.section}-${String(row.id)}`}>
                      <Link
                        to={paths[row.section]}
                        className="flex flex-col underline-offset-4 hover:underline"
                      >
                        <span className="text-body wrap-anywhere break-keep">{row.title}</span>
                        <span className="text-body-sm text-muted-foreground">
                          {`${sectionLabels[row.section]} · ${formatDate(serviceToday(new Date(row.updatedAt)))}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
          </div>
          {dashboardSections.every((s) => data.counts[s] === 0) ? (
            <EmptyState
              title="Nothing here yet"
              description="Add education, career, projects, skills, or certifications and a summary shows up here."
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
