import { closingDays, closingState, deadlineDayText, serviceTime } from './deadline';
import { flatFieldOf } from './form-state';
import { requestJson } from './lib/api';
import { apiKey, useApiQuery } from './lib/query';
import { listQuery } from './list-query';

// Applications, shown as "Application" under the Cover letters menu (#36 API, #48 list, #49 form): API
// calls and display rules. The screens are in applications.tsx. One row is one job applied for at one company.

// The same nine stages as backend/src/routes/applications.ts, in the order the form offers them (#229, #440).
export const applicationStatuses = [
  'considering',
  'drafting',
  'submitted',
  'document_passed',
  'first_interview',
  'second_interview',
  'offer',
  'rejected',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

// The pick lists of the posting fields (#440, #441), the same values as backend/src/routes/applications.ts.
export const companySizes = ['large', 'mid_sized', 'small', 'unknown'] as const;
export const companySizeLabels: Record<(typeof companySizes)[number], string> = {
  large: 'Large',
  mid_sized: 'Mid-sized',
  small: 'Small and startup',
  unknown: 'Unknown',
};
export const watchKinds = ['interest', 'similar'] as const;
export const watchLabels: Record<(typeof watchKinds)[number], string> = {
  interest: 'Interest company',
  similar: 'Similar company',
};
export const fitLevels = ['high', 'medium', 'low_to_medium', 'entry_level', 'unverified'] as const;
export const fitLabels: Record<(typeof fitLevels)[number], string> = {
  high: 'High',
  medium: 'Medium',
  low_to_medium: 'Low to medium',
  entry_level: 'Entry level',
  unverified: 'Unverified',
};
export const deadlineKinds = ['date', 'rolling', 'check_posting'] as const;
export const deadlineKindLabels: Record<(typeof deadlineKinds)[number], string> = {
  date: 'Date',
  rolling: 'Rolling',
  check_posting: 'Check posting',
};
export const testStatuses = ['none', 'has_test', 'unknown'] as const;
export const testStatusLabels: Record<(typeof testStatuses)[number], string> = {
  none: 'No test',
  has_test: 'Has a test',
  unknown: 'Unknown',
};
export const postingSources = [
  'wanted',
  'jobkorea',
  'company_site',
  'headhunter',
  'other',
] as const;
export const postingSourceLabels: Record<(typeof postingSources)[number], string> = {
  wanted: 'Wanted',
  jobkorea: 'JobKorea',
  company_site: 'Company site',
  headhunter: 'Headhunter',
  other: 'Other',
};

/**
 * The posting fields of an application (#440). The server always sends them; they are optional here so a row built
 * without them (a test, an older answer) still type-checks, and every reader falls back to the default.
 */
type PostingFields = {
  companyGroup?: string | null;
  companySize?: (typeof companySizes)[number];
  companyKind?: string | null;
  watch?: (typeof watchKinds)[number] | null;
  fit?: (typeof fitLevels)[number] | null;
  deadlineKind?: (typeof deadlineKinds)[number];
  /** HH:MM in Asia/Seoul on the `deadline` day; null means no time. */
  deadlineTime?: string | null;
  selectionProcess?: string | null;
  testStatus?: (typeof testStatuses)[number];
  experience?: string | null;
  minYears?: number | null;
  maxYears?: number | null;
  duties?: string | null;
  technologies?: string[];
  location?: string | null;
  salary?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryTag?: string | null;
  source?: (typeof postingSources)[number];
};

export type Application = PostingFields & {
  id: number;
  companyName: string;
  position: string | null;
  postingUrl: string | null;
  /** null means there is no deadline (#36: never a placeholder date). */
  deadline: string | null;
  status: ApplicationStatus;
  memo: string | null;
};

export const applicationStatusLabels: Record<ApplicationStatus, string> = {
  considering: 'Considering',
  drafting: 'Drafting',
  submitted: 'Submitted',
  document_passed: 'Document passed',
  first_interview: 'First interview',
  second_interview: 'Second interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

// The badge style per status. The word carries the status; the fill only helps tell the groups apart:
// writing, sent, interviewing, good news, and ended.
export const applicationStatusVariant = {
  considering: 'outline',
  drafting: 'default',
  submitted: 'secondary',
  document_passed: 'secondary',
  first_interview: 'warning',
  second_interview: 'warning',
  offer: 'success',
  rejected: 'destructive',
  withdrawn: 'outline',
} as const satisfies Record<ApplicationStatus, string>;

/**
 * The pipeline columns (#364): six groups of the nine statuses. Dropping a card on a group sets the group's first
 * status (`dropStatus`); the Move to menu offers every status for the exact one.
 */
export const applicationGroups = [
  { id: 'considering', label: 'Considering', statuses: ['considering'] },
  { id: 'drafting', label: 'Drafting', statuses: ['drafting'] },
  { id: 'submitted', label: 'Submitted', statuses: ['submitted', 'document_passed'] },
  { id: 'interviewing', label: 'Interviewing', statuses: ['first_interview', 'second_interview'] },
  { id: 'offer', label: 'Offer', statuses: ['offer'] },
  { id: 'closed', label: 'Closed', statuses: ['rejected', 'withdrawn'] },
] as const satisfies readonly {
  id: string;
  label: string;
  statuses: readonly ApplicationStatus[];
}[];

export const groupOfStatus = (status: ApplicationStatus) =>
  applicationGroups.find((group) => (group.statuses as readonly string[]).includes(status))!;

/** The status a card gets when it is dropped on a group: the group's first. */
export const dropStatus = (groupId: string) =>
  applicationGroups.find((group) => group.id === groupId)?.statuses[0];

/**
 * "Due Nov 20, 2026 · 18:00 · D-15", "Rolling", "Check posting" or "No deadline". The countdown ("D-15", "Due today",
 * "Overdue") only matters while the cover letter is still being written; an application past that stage shows the date
 * alone. It counts to the day the deadline closes, so a 12/31 00:00 deadline is due today on 12/30 (#522).
 */
export function deadlineText(
  application: Pick<Application, 'deadline' | 'deadlineKind' | 'deadlineTime' | 'status'>,
  today: string,
  time = serviceTime(),
) {
  const days = closingDays(application, today);
  if (days === null) return deadlineDayText(application);
  const date = `Due ${deadlineDayText(application)}`;
  if (application.status !== 'drafting') return date;
  if (closingState(application, today, time) === 'closed') return `${date} · Overdue`;
  return `${date} · ${days === 0 ? 'Due today' : `D-${String(days)}`}`;
}

/** How many days ahead the Today page looks (#245). */
export const todayWindowDays = 7;

/**
 * The applications the Today page shows (#245): drafts whose deadline is overdue, today, or within the next
 * `todayWindowDays` days. An application past drafting no longer needs its letter written, and one
 * without a deadline has nothing to be late for. Earliest deadline first, so the most overdue comes first.
 */
export function dueApplications(rows: readonly Application[], today: string, time = serviceTime()) {
  // A day without a time closes at its end, after every time on it.
  const closesAt = (row: Application) => `${row.deadline ?? ''} ${row.deadlineTime ?? '24:00'}`;
  const due = rows
    .filter((row) => row.status === 'drafting')
    .flatMap((row) => {
      const days = closingDays(row, today);
      if (days === null || days > todayWindowDays) return [];
      return [{ row, days, closed: closingState(row, today, time) === 'closed' }];
    })
    .sort(
      (a, b) =>
        closesAt(a.row).localeCompare(closesAt(b.row)) ||
        a.row.companyName.localeCompare(b.row.companyName),
    );
  return {
    overdue: due.filter(({ closed }) => closed).map(({ row }) => row),
    today: due.filter(({ days, closed }) => !closed && days === 0).map(({ row }) => row),
    soon: due.filter(({ days }) => days > 0).map(({ row }) => row),
  };
}

export type ApplicationPaths = {
  list: string;
  create: string;
  edit: (id: number) => string;
  /** One application's cover letter questions (#50). */
  questions: (id: number | string) => string;
  /** The form for them (#51). */
  editQuestions: (id: number | string) => string;
  /** The screen that tailors the resume to one application's posting (#456). */
  tailor: (id: number | string) => string;
};

// A number the person typed goes as the number, or as the text when it is not one, so the server refuses it with a
// message under the field instead of the browser quietly clearing it.
type TypedCount = number | string | null;

type ApplicationInput = Omit<
  Application,
  'id' | 'minYears' | 'maxYears' | 'salaryMin' | 'salaryMax'
> & {
  minYears?: TypedCount;
  maxYears?: TypedCount;
  salaryMin?: TypedCount;
  salaryMax?: TypedCount;
};

/** The form keeps every field as the text in its input; the status is one of the three values. */
export type ApplicationForm = {
  companyName: string;
  position: string;
  postingUrl: string;
  deadline: string;
  status: ApplicationStatus;
  memo: string;
  // The posting fields (#441). Pick lists hold '' for none; counts are the text in their input.
  companyGroup: string;
  companySize: (typeof companySizes)[number];
  companyKind: string;
  watch: '' | (typeof watchKinds)[number];
  fit: '' | (typeof fitLevels)[number];
  deadlineKind: (typeof deadlineKinds)[number];
  deadlineTime: string;
  selectionProcess: string;
  testStatus: (typeof testStatuses)[number];
  experience: string;
  minYears: string;
  maxYears: string;
  duties: string;
  technologies: string[];
  location: string;
  salary: string;
  salaryMin: string;
  salaryMax: string;
  salaryTag: string;
  source: (typeof postingSources)[number];
};

// A new application starts as drafting: the cover letter is usually written before it is sent.
export const emptyApplicationForm: ApplicationForm = {
  companyName: '',
  position: '',
  postingUrl: '',
  deadline: '',
  status: 'drafting',
  memo: '',
  companyGroup: '',
  companySize: 'unknown',
  companyKind: '',
  watch: '',
  fit: '',
  deadlineKind: 'date',
  deadlineTime: '',
  selectionProcess: '',
  testStatus: 'unknown',
  experience: '',
  minYears: '',
  maxYears: '',
  duties: '',
  technologies: [],
  location: '',
  salary: '',
  salaryMin: '',
  salaryMax: '',
  salaryTag: '',
  source: 'other',
};

/** A new posting starts as Considering: it is on the shortlist and nothing is being written yet. */
export const emptyPostingForm: ApplicationForm = { ...emptyApplicationForm, status: 'considering' };

export function toApplicationForm(application: Application): ApplicationForm {
  return {
    companyName: application.companyName,
    position: application.position ?? '',
    postingUrl: application.postingUrl ?? '',
    deadline: application.deadline ?? '',
    status: application.status,
    memo: application.memo ?? '',
    companyGroup: application.companyGroup ?? '',
    companySize: application.companySize ?? 'unknown',
    companyKind: application.companyKind ?? '',
    watch: application.watch ?? '',
    fit: application.fit ?? '',
    deadlineKind: application.deadlineKind ?? 'date',
    deadlineTime: application.deadlineTime ?? '',
    selectionProcess: application.selectionProcess ?? '',
    testStatus: application.testStatus ?? 'unknown',
    experience: application.experience ?? '',
    minYears:
      application.minYears === null || application.minYears === undefined
        ? ''
        : String(application.minYears),
    maxYears:
      application.maxYears === null || application.maxYears === undefined
        ? ''
        : String(application.maxYears),
    duties: application.duties ?? '',
    technologies: application.technologies ?? [],
    location: application.location ?? '',
    salary: application.salary ?? '',
    salaryMin:
      application.salaryMin === null || application.salaryMin === undefined
        ? ''
        : String(application.salaryMin),
    salaryMax:
      application.salaryMax === null || application.salaryMax === undefined
        ? ''
        : String(application.salaryMax),
    salaryTag: application.salaryTag ?? '',
    source: application.source ?? 'other',
  };
}

/**
 * A blank deadline means there is no deadline, so it goes as null. Blank text goes as '' and the
 * server stores it as NULL.
 */
export function toApplicationInput(form: ApplicationForm): ApplicationInput {
  const count = (text: string): TypedCount => {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
  };
  const posting = form.deadlineKind === 'date';
  return {
    ...form,
    // A rolling or check-posting deadline has no day or time; the server refuses one that does.
    deadline: !posting || form.deadline === '' ? null : form.deadline,
    deadlineTime: !posting || form.deadlineTime === '' ? null : form.deadlineTime,
    watch: form.watch === '' ? null : form.watch,
    fit: form.fit === '' ? null : form.fit,
    minYears: count(form.minYears),
    maxYears: count(form.maxYears),
    salaryMin: count(form.salaryMin),
    salaryMax: count(form.salaryMax),
  };
}

/**
 * Only the fields every application has. A status move sends these: the server keeps the posting fields a body
 * leaves out, so a drag on the board can never overwrite them.
 */
function toBaseInput(form: ApplicationForm): ApplicationInput {
  return {
    companyName: form.companyName,
    position: form.position,
    postingUrl: form.postingUrl,
    deadline: form.deadline === '' ? null : form.deadline,
    status: form.status,
    memo: form.memo,
  };
}

/** The form field a server validation path names (see form-state.tsx). */
export const applicationFieldOf = flatFieldOf(emptyApplicationForm);

const base = '/api/applications';

/** The list (#152): the list screen and the Edit screen share its cache entry. */
export const applicationList = listQuery(
  base,
  (body: { applications: Application[] }) => body.applications,
  (body: { application: Application }) => body.application,
);

/** What is deleted with an application (#532); its status history always is. */
export type DeleteSummary = {
  questions: number;
  interviews: number;
  /** Whether posting requirements were saved. */
  requirements: boolean;
  resumeVersions: number;
  highlightedProjects: number;
};

export const applicationApi = {
  deleteSummary: (id: number) =>
    requestJson<{ summary: DeleteSummary }>(`${base}/${String(id)}/delete-summary`),
  create: (input: ApplicationInput) =>
    requestJson<{ application: Application }>(base, { method: 'POST', body: input }),
  update: (id: number, input: ApplicationInput) =>
    requestJson<{ application: Application }>(`${base}/${id}`, { method: 'PUT', body: input }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
  /** A status change is the update with the other fields as they are; the server writes the history row (#229). */
  move: (application: Application, status: ApplicationStatus) =>
    requestJson<{ application: Application }>(`${base}/${application.id}`, {
      method: 'PUT',
      body: toBaseInput({ ...toApplicationForm(application), status }),
    }),
};

/** One change of stage (#229); `fromStatus` is null for the first row. `date` is YYYY-MM-DD in the service time zone. */
export type StatusChange = {
  id: number;
  fromStatus: ApplicationStatus | null;
  status: ApplicationStatus;
  date: string;
};

export const statusHistoryPath = (applicationId: string) =>
  `/api/applications/${encodeURIComponent(applicationId)}/status-history`;

/** The stage changes of one application, oldest first, through the shared query layer. */
export function useStatusHistory(applicationId: string, enabled: boolean) {
  return useApiQuery<{ history: StatusChange[] }>(
    apiKey(statusHistoryPath(applicationId)),
    statusHistoryPath(applicationId),
    { enabled },
  );
}
