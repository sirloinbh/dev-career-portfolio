import {
  type Application,
  type ApplicationStatus,
  applicationStatuses,
  applicationStatusLabels,
} from './application-data';
import { closingDays, closingState, serviceTime } from './deadline';
import { formatDate } from './lib/format';
import { skillCategories, skillCategoryLabels, type SkillWithUsage } from './skill-data';
import type { DonutSlice, DonutTone } from './ui-local/donut-chart';

// Dashboard (#221): the shape of GET /api/dashboard and the display rules. The screen is in dashboard.tsx.

export const dashboardSections = [
  'educations',
  'careers',
  'projects',
  'skills',
  'certifications',
  'applications',
] as const;
export type DashboardSection = (typeof dashboardSections)[number];

export type Dashboard = {
  today: string;
  windows: { deadlineDays: number; interviewDays: number; expiryDays: number; postingDays: number };
  counts: Record<DashboardSection, number>;
  upcomingDeadlines: {
    id: number;
    companyName: string;
    position: string | null;
    deadline: string;
    /** HH:MM in the service time zone, or null for a day without a time. */
    deadlineTime: string | null;
  }[];
  /** Postings that close from today to the day after tomorrow, soonest first (#443). */
  closingPostings: {
    id: number;
    companyName: string;
    position: string | null;
    deadline: string;
    /** HH:MM in the service time zone, or null for a day without a time. */
    deadlineTime: string | null;
  }[];
  upcomingInterviews: {
    id: number;
    applicationId: number;
    companyName: string;
    position: string | null;
    round: number;
    /** YYYY-MM-DD and HH:MM in the service time zone. */
    date: string;
    time: string;
  }[];
  expiringCertifications: { id: number; name: string; issuer: string; expiryDate: string }[];
  recentlyChanged: { section: DashboardSection; id: number; title: string; updatedAt: string }[];
};

export const sectionLabels: Record<DashboardSection, string> = {
  educations: 'Education',
  careers: 'Career',
  projects: 'Projects',
  skills: 'Skills',
  certifications: 'Certifications',
  applications: 'Cover letters',
};

/** "Due today", "Due tomorrow" or "D-5" for a date inside the window; dates are YYYY-MM-DD in the service time zone. */
function countdownText(days: number) {
  if (days === 0) return 'Today';
  return `D-${String(days)}`;
}

/** "Nov 20, 2026 · D-4 · 18:00" for a deadline, counted to the day it closes (#522). */
export function deadlineWithCountdown(
  row: { deadline: string; deadlineTime: string | null },
  today: string,
) {
  const text = dateWithCountdown(row.deadline, closingDays(row, today) ?? 0);
  return row.deadlineTime ? `${text} · ${row.deadlineTime}` : text;
}

/** "November 20, 2026 · D-4". */
export function dateWithCountdown(date: string, days: number) {
  return `${formatDate(date)} · ${countdownText(days)}`;
}

/** "5 items" / "1 item". */
export function itemCountText(count: number) {
  return `${String(count)} ${count === 1 ? 'item' : 'items'}`;
}

// Dashboard cards and charts (#366): worked out from the applications, skills and careers lists.

/** Applications still in play: everything except Considering (not applied yet), Rejected and Withdrawn. */
export function activeApplications(rows: readonly Application[]) {
  return rows.filter(
    (row) =>
      row.status !== 'considering' && row.status !== 'rejected' && row.status !== 'withdrawn',
  );
}

/** Drafts whose deadline closes from now to `days` days ahead (overdue ones are not counted). */
export function deadlinesWithin(
  rows: readonly Application[],
  today: string,
  days: number,
  time = serviceTime(),
) {
  return rows.filter((row) => {
    if (row.status !== 'drafting') return false;
    const left = closingDays(row, today);
    return left !== null && left <= days && closingState(row, today, time) !== 'closed';
  });
}

const statusTone: Record<ApplicationStatus, DonutTone> = {
  considering: 'muted',
  drafting: 'primary',
  submitted: 'muted',
  document_passed: 'muted',
  first_interview: 'warning',
  second_interview: 'warning',
  offer: 'success',
  rejected: 'destructive',
  withdrawn: 'muted',
};

/** One slice per status, in the form's order, with 0 for a status nobody is in. */
export function statusSlices(rows: readonly Application[]): DonutSlice[] {
  return applicationStatuses.map((status) => ({
    label: applicationStatusLabels[status],
    value: rows.filter((row) => row.status === status).length,
    tone: statusTone[status],
  }));
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Per category that has skills: the average proficiency (1 to 5) and the average months of use. */
export function skillCategoryStats(skills: readonly SkillWithUsage[]) {
  return skillCategories
    .map((category) => {
      const rows = skills.filter((skill) => skill.category === category);
      const average = (pick: (skill: SkillWithUsage) => number) =>
        rows.length === 0
          ? 0
          : round1(rows.reduce((sum, skill) => sum + pick(skill), 0) / rows.length);
      return {
        label: skillCategoryLabels[category],
        proficiency: average((skill) => skill.proficiency),
        usedMonths: average((skill) => skill.usedMonths),
        count: rows.length,
      };
    })
    .filter((stat) => stat.count > 0);
}

/** The strongest skills, by proficiency then months of use then name. */
export function topSkills(skills: readonly SkillWithUsage[], limit: number) {
  return [...skills]
    .sort(
      (a, b) =>
        b.proficiency - a.proficiency ||
        b.usedMonths - a.usedMonths ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}
