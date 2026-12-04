import { flatFieldOf } from './form-state';
import { requestJson } from './lib/api';
import { formatDate } from './lib/format';
import { listQuery } from './list-query';

// Work history (#32 API, #40 list, #41 form): API calls and display rules. The screens are in
// careers.tsx.

// The same five values, in the same order, as backend/src/routes/careers.ts.
export const employmentTypes = ['full_time', 'contract', 'intern', 'freelance', 'other'] as const;
type EmploymentType = (typeof employmentTypes)[number];

export type Career = {
  id: number;
  company: string;
  department: string | null;
  position: string | null;
  employmentType: EmploymentType;
  startDate: string;
  /** null means the job is still held (#32: there is no separate status field). */
  endDate: string | null;
  duties: string | null;
  achievements: string | null;
};

export const employmentTypeLabels: Record<EmploymentType, string> = {
  full_time: 'Full-time',
  contract: 'Contract',
  intern: 'Intern',
  freelance: 'Freelance',
  other: 'Other',
};

/** A job with no end date is the one still held. */
export const isCurrent = (career: Pick<Career, 'endDate'>) => career.endDate === null;

/** "Mar 2, 2020 – Dec 29, 2023", or "Jan 2, 2024 – Present" while the job is held. */
export function careerPeriodText(career: Pick<Career, 'startDate' | 'endDate'>) {
  return `${formatDate(career.startDate)} – ${career.endDate ? formatDate(career.endDate) : 'Present'}`;
}

/** "Backend team · Senior · Full-time": the parts that were entered, then the employment type. */
export function roleText(career: Pick<Career, 'department' | 'position' | 'employmentType'>) {
  return [career.department, career.position, employmentTypeLabels[career.employmentType]]
    .filter(Boolean)
    .join(' · ');
}

/** The totals the server returns with the career list (#355): whole months, overlaps counted once. */
export type Experience = { workMonths: number; internMonths: number };

export type CareerPaths = {
  list: string;
  create: string;
  edit: (id: number) => string;
  /** Where a project linked to a career is edited (#224). */
  projectEdit: (id: number) => string;
};

type CareerInput = Omit<Career, 'id'>;

/** The form keeps every field as the text in its input. */
export type CareerForm = {
  company: string;
  department: string;
  position: string;
  employmentType: EmploymentType;
  startDate: string;
  endDate: string;
  duties: string;
  achievements: string;
};

export const emptyCareerForm: CareerForm = {
  company: '',
  department: '',
  position: '',
  employmentType: 'full_time',
  startDate: '',
  endDate: '',
  duties: '',
  achievements: '',
};

export function toCareerForm(career: Career): CareerForm {
  return {
    company: career.company,
    department: career.department ?? '',
    position: career.position ?? '',
    employmentType: career.employmentType,
    startDate: career.startDate,
    endDate: career.endDate ?? '',
    duties: career.duties ?? '',
    achievements: career.achievements ?? '',
  };
}

/**
 * A blank end date means the job is still held, so it goes as null. Blank text goes as '' and the
 * server stores it as NULL; a blank start date goes as '' so the server answers in English.
 */
export function toCareerInput(form: CareerForm): CareerInput {
  return { ...form, endDate: form.endDate === '' ? null : form.endDate };
}

/** The form field a server validation path names (see form-state.tsx). */
export const careerFieldOf = flatFieldOf(emptyCareerForm);

const base = '/api/careers';

/** The list (#152): the list screen and the Edit screen share its cache entry. */
export const careerList = listQuery(
  base,
  (body: { careers: Career[] }) => body.careers,
  (body: { career: Career }) => body.career,
);

export const careerApi = {
  create: (input: CareerInput) =>
    requestJson<{ career: Career }>(base, { method: 'POST', body: input }),
  update: (id: number, input: CareerInput) =>
    requestJson<{ career: Career }>(`${base}/${id}`, { method: 'PUT', body: input }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
};
