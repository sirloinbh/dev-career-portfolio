// Turns the sheets of the job posting workbook (#445) into application inputs, with no database and no file reading, so
// every rule can be tested with plain arrays. The workbook has one sheet per company size; the sheets have different
// headers, so columns are found by header name, not by position.

export type Cell = string | number | boolean | Date | null | undefined;
export type SheetRows = { sheet: string; data: Cell[][] };

type Size = 'large' | 'mid_sized' | 'small' | 'unknown';

/** What a sheet name means: its company size and whether its rows are the watch list. */
type SheetKind = { size: Size; watchList: boolean };

const sheetKinds: { match: (name: string) => boolean; kind: SheetKind }[] = [
  {
    match: (n) => n.includes('관심') || n.includes('유사'),
    kind: { size: 'unknown', watchList: true },
  },
  { match: (n) => n.includes('대기업'), kind: { size: 'large', watchList: false } },
  { match: (n) => n.includes('중견'), kind: { size: 'mid_sized', watchList: false } },
  {
    match: (n) => n.includes('중소') || n.includes('스타트업'),
    kind: { size: 'small', watchList: false },
  },
];

/** Sheets that hold no postings. */
const ignoredSheets = ['확인 메모', '드롭다운 옵션'];

export function classifySheet(name: string): SheetKind | 'ignored' | 'unknown' {
  const trimmed = name.trim();
  if (ignoredSheets.includes(trimmed)) return 'ignored';
  return sheetKinds.find((item) => item.match(trimmed))?.kind ?? 'unknown';
}

const normalizeHeader = (value: Cell) =>
  typeof value === 'string' ? value.replace(/[\s()（）]/g, '').toLowerCase() : '';

type Field =
  | 'companyName'
  | 'companyGroup'
  | 'position'
  | 'deadline'
  | 'selectionProcess'
  | 'experience'
  | 'duties'
  | 'technologies'
  | 'memo'
  | 'location'
  | 'salary'
  | 'salaryTag'
  | 'companyKind'
  | 'fit'
  | 'category'
  | 'postingUrl';

// Normalised header (spaces and brackets removed) to field. A header that starts with 연봉 is the salary column.
const headerFields: Record<string, Field> = {
  회사: 'companyName',
  회사그룹: 'companyGroup',
  포지션: 'position',
  마감: 'deadline',
  전형시험: 'selectionProcess',
  요구경력: 'experience',
  경력조건: 'experience',
  업무·기술: 'duties',
  주요업무·기술: 'duties',
  공고에나온기술: 'technologies',
  '걸리는점·메모': 'memo',
  메모: 'memo',
  근무지: 'location',
  원티드연봉태그: 'salaryTag',
  기업구분: 'companyKind',
  적합도: 'fit',
  구분: 'category',
  공고링크: 'postingUrl',
};

const fieldOfHeader = (header: Cell): Field | undefined => {
  const key = normalizeHeader(header);
  if (key === '') return undefined;
  if (key.startsWith('연봉')) return 'salary';
  return headerFields[key];
};

export type ColumnMap = Partial<Record<Field, number>>;

/** The header row (one of the first rows that names a company and a posting link) and its column map. */
export function findHeader(data: Cell[][]): { row: number; columns: ColumnMap } | undefined {
  for (const [row, cells] of data.slice(0, 10).entries()) {
    const columns: ColumnMap = {};
    for (const [index, cell] of cells.entries()) {
      const field = fieldOfHeader(cell);
      if (field && columns[field] === undefined) columns[field] = index;
    }
    if (columns.companyName !== undefined && columns.postingUrl !== undefined) {
      return { row, columns };
    }
  }
  return undefined;
}

const text = (value: Cell): string | null => {
  if (value === null || value === undefined) return null;
  const result = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
  return result === '' ? null : result;
};

const pad = (value: number) => String(value).padStart(2, '0');
const isRealDay = (year: number, month: number, day: number) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

export type Deadline = {
  deadlineKind: 'date' | 'rolling' | 'check_posting';
  deadline: string | null;
  deadlineTime: string | null;
  warning?: string;
};

/** A date cell, "2026-12-31 18:00", "2026.12.31", "상시", "상시채용" or "공고 확인". Anything else asks to check the posting. */
export function parseDeadline(value: Cell): Deadline {
  const none: Deadline = { deadlineKind: 'date', deadline: null, deadlineTime: null };
  if (value instanceof Date) {
    const [y, m, d] = [value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()];
    // A workbook stores a date-only cell and a cell at exactly 00:00 as the same number, so midnight here means "no time"
    // (open all day). A deadline at 00:00 is kept when it is written as text ("2026-12-31 00:00"), see below (#477).
    const hasTime = value.getUTCHours() !== 0 || value.getUTCMinutes() !== 0;
    return {
      deadlineKind: 'date',
      deadline: `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`,
      deadlineTime: hasTime ? `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}` : null,
    };
  }
  const raw = text(value);
  if (raw === null) return none;
  if (raw.replace(/\s/g, '').startsWith('상시')) {
    return { deadlineKind: 'rolling', deadline: null, deadlineTime: null };
  }
  if (raw.replace(/\s/g, '') === '공고확인') {
    return { deadlineKind: 'check_posting', deadline: null, deadlineTime: null };
  }
  const day = /(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/.exec(raw);
  if (day && isRealDay(Number(day[1]), Number(day[2]), Number(day[3]))) {
    const time = /(\d{1,2}):(\d{2})/.exec(raw.slice((day.index ?? 0) + day[0].length));
    const validTime = time && Number(time[1]) <= 23 && Number(time[2]) <= 59;
    return {
      deadlineKind: 'date',
      deadline: `${day[1] ?? ''}-${pad(Number(day[2]))}-${pad(Number(day[3]))}`,
      deadlineTime: validTime ? `${pad(Number(time[1]))}:${time[2] ?? '00'}` : null,
    };
  }
  return {
    deadlineKind: 'check_posting',
    deadline: null,
    deadlineTime: null,
    warning: `Deadline "${raw}" was not understood; set to check the posting`,
  };
}

/** "3~10년" is 3 to 10, "3년 이상" is at least 3, "5년 이하" is at most 5. No number means no range. */
export function parseYears(value: Cell): { minYears: number | null; maxYears: number | null } {
  const raw = text(value);
  const empty = { minYears: null, maxYears: null };
  if (raw === null) return empty;
  const range = /(\d+)\s*[~\-–]\s*(\d+)/.exec(raw);
  if (range) return { minYears: Number(range[1]), maxYears: Number(range[2]) };
  const single = /(\d+)\s*년/.exec(raw);
  if (!single) return empty;
  const years = Number(single[1]);
  if (/이하|미만/.test(raw)) return { minYears: null, maxYears: years };
  return { minYears: years, maxYears: /이상|↑|\+/.test(raw) ? null : years };
}

const toNumber = (digits: string) => Number(digits.replace(/,/g, ''));

/** "4,000~6,000만원" is 4000 to 6000 (man-won, 만원); "5,000만원 이상" is at least 5000. Other units are left as text. */
export function parseSalary(value: Cell): { salaryMin: number | null; salaryMax: number | null } {
  const raw = text(value);
  const empty = { salaryMin: null, salaryMax: null };
  if (raw === null || !raw.includes('만')) return empty;
  const range = /(\d[\d,]*)\s*[~\-–]\s*(\d[\d,]*)\s*만/.exec(raw);
  if (range) return { salaryMin: toNumber(range[1] ?? ''), salaryMax: toNumber(range[2] ?? '') };
  const single = /(\d[\d,]*)\s*만/.exec(raw);
  if (!single) return empty;
  const amount = toNumber(single[1] ?? '');
  if (/이하|미만/.test(raw)) return { salaryMin: null, salaryMax: amount };
  return { salaryMin: amount, salaryMax: /이상/.test(raw) ? null : amount };
}

export const parseTechnologies = (value: Cell): string[] =>
  (text(value) ?? '')
    .split(/[,/·;\n、]/)
    .map((item) => item.trim())
    .filter((item) => item !== '');

const sourceHosts: [RegExp, 'wanted' | 'jobkorea' | 'other'][] = [
  [/(^|\.)wanted\.co\.kr$/, 'wanted'],
  [/(^|\.)jobkorea\.co\.kr$/, 'jobkorea'],
  [
    /(^|\.)(saramin\.co\.kr|jumpit\.co\.kr|linkedin\.com|catch\.co\.kr|incruit\.com|programmers\.co\.kr|rocketpunch\.com|remember\.co\.kr|jobplanet\.co\.kr)$/,
    'other',
  ],
];

/** Where a posting was found, from its link: a known job board, or the company's own site. */
export function detectSource(url: string | null): 'wanted' | 'jobkorea' | 'company_site' | 'other' {
  if (url === null || !URL.canParse(url)) return 'other';
  const host = new URL(url).hostname.toLowerCase();
  return sourceHosts.find(([pattern]) => pattern.test(host))?.[1] ?? 'company_site';
}

const fitWords: [RegExp, string][] = [
  [/낮음.*중간|중간.*이하|하.*중/, 'low_to_medium'],
  [/신입/, 'entry_level'],
  [/높|상/, 'high'],
  [/중/, 'medium'],
  [/미확인|확인.*필요|미정/, 'unverified'],
];

function parseFit(value: Cell): { fit: string | null; watch: 'interest' | 'similar' | null } {
  const raw = text(value);
  if (raw === null) return { fit: null, watch: null };
  if (raw.includes('관심')) return { fit: null, watch: 'interest' };
  if (raw.includes('유사')) return { fit: null, watch: 'similar' };
  const unverified = /미확인|확인.*필요|미정/.test(raw);
  if (unverified) return { fit: 'unverified', watch: null };
  return { fit: fitWords.find(([pattern]) => pattern.test(raw))?.[1] ?? null, watch: null };
}

function parseTest(selection: string | null): 'none' | 'has_test' | 'unknown' {
  if (selection === null) return 'unknown';
  if (/시험|테스트|코딩|과제/.test(selection)) {
    return /없음|무/.test(selection) && !/있음/.test(selection) ? 'none' : 'has_test';
  }
  return 'unknown';
}

export type ParsedRow = {
  /** 1-based row number in the sheet, as Excel shows it. */
  row: number;
  /** The body to validate and save (status is added by the route). */
  input: Record<string, unknown>;
  warnings: string[];
};

export type ParsedSheet =
  | { sheet: string; state: 'ignored' }
  | { sheet: string; state: 'unknown' }
  | { sheet: string; state: 'no-header' }
  | { sheet: string; state: 'read'; size: Size; watchList: boolean; rows: ParsedRow[] };

/** One sheet: the rows below the header that have a company or a link. */
export function parseSheet({ sheet, data }: SheetRows): ParsedSheet {
  const kind = classifySheet(sheet);
  if (kind === 'ignored') return { sheet, state: 'ignored' };
  if (kind === 'unknown') return { sheet, state: 'unknown' };
  const header = findHeader(data);
  if (!header) return { sheet, state: 'no-header' };
  const { columns } = header;
  const at = (cells: Cell[], field: Field) => {
    const index = columns[field];
    return index === undefined ? null : (cells[index] ?? null);
  };
  const rows: ParsedRow[] = [];
  for (const [offset, cells] of data.slice(header.row + 1).entries()) {
    const company = text(at(cells, 'companyName'));
    const url = text(at(cells, 'postingUrl'));
    if (company === null && url === null) continue;
    const warnings: string[] = [];
    const deadline = parseDeadline(at(cells, 'deadline'));
    if (deadline.warning) warnings.push(deadline.warning);
    const selection = text(at(cells, 'selectionProcess'));
    // The fit column is 적합도; 구분 holds the watch kind (관심 or 유사) on the watch list sheet, or a fit on others.
    const byFit = parseFit(at(cells, 'fit'));
    const byCategory = parseFit(at(cells, 'category'));
    const fit = { fit: byFit.fit ?? byCategory.fit, watch: byFit.watch ?? byCategory.watch };
    const rawFit = text(at(cells, 'fit')) ?? text(at(cells, 'category'));
    if (rawFit !== null && fit.fit === null && fit.watch === null) {
      warnings.push(`Fit "${rawFit}" was not understood; left empty`);
    }
    const salary = text(at(cells, 'salary'));
    const experience = text(at(cells, 'experience'));
    const input: Record<string, unknown> = {
      companyName: company ?? '',
      position: text(at(cells, 'position')),
      postingUrl: url,
      memo: text(at(cells, 'memo')),
      companyGroup: text(at(cells, 'companyGroup')),
      companySize: kind.size,
      companyKind: text(at(cells, 'companyKind')),
      watch: kind.watchList ? (fit.watch ?? 'interest') : null,
      fit: fit.fit,
      ...deadline,
      selectionProcess: selection,
      testStatus: parseTest(selection),
      experience,
      ...parseYears(experience),
      duties: text(at(cells, 'duties')),
      technologies: parseTechnologies(at(cells, 'technologies')),
      location: text(at(cells, 'location')),
      salary,
      ...parseSalary(salary),
      salaryTag: text(at(cells, 'salaryTag')),
      source: detectSource(url),
    };
    delete input['warning'];
    rows.push({ row: header.row + offset + 2, input, warnings });
  }
  return { sheet, state: 'read', size: kind.size, watchList: kind.watchList, rows };
}
