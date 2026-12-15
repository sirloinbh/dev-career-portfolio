import {
  type Application,
  companySizes,
  fitLevels,
  postingSources,
  testStatuses,
  watchKinds,
} from './application-data';
import { closingState } from './posting-data';

// The filters of the Postings screen (#444): the narrowing rules of the spreadsheet's notes sheet. They live in the URL
// query, so a filtered view can be reopened, and apply to the `considering` applications already loaded.

export const regions = ['seoul', 'gyeonggi'] as const;
export const regionLabels: Record<(typeof regions)[number], string> = {
  seoul: 'Seoul',
  gyeonggi: 'Gyeonggi',
};

// Words that put a location in a region, written as \u escapes (source files stay English). Postings name places in
// Korean or English, by city or by region: Seoul, Gyeonggi, Pangyo, Bundang, Seongnam, Suwon, Yongin, and so on.
const regionWords: Record<(typeof regions)[number], readonly string[]> = {
  seoul: ['\uc11c\uc6b8', 'seoul'],
  gyeonggi: [
    '\uacbd\uae30',
    'gyeonggi',
    '\ud310\uad50',
    'pangyo',
    '\ubd84\ub2f9',
    '\uc131\ub0a8',
    '\uc218\uc6d0',
    '\uc6a9\uc778',
    '\uace0\uc591',
    '\uc548\uc591',
    '\uacfc\ucc9c',
    '\ud558\ub0a8',
    '\ubd80\ucc9c',
    '\uad11\uba85',
    '\ud654\uc131',
    '\ud3c9\ud0dd',
    '\uc548\uc0b0',
    '\uc2dc\ud765',
    '\uae40\ud3ec',
    '\uc758\uc815\ubd80',
    '\ud30c\uc8fc',
  ],
};

export type PostingFilters = {
  fit: string;
  watch: string;
  size: string;
  source: string;
  test: string;
  tech: string;
  region: string;
  /** The years of experience the posting must accept, as typed. */
  years: string;
  /** The salary the posting's top end must reach (10,000 KRW), as typed. */
  salary: string;
  hideClosed: boolean;
};

export const emptyFilters: PostingFilters = {
  fit: '',
  watch: '',
  size: '',
  source: '',
  test: '',
  tech: '',
  region: '',
  years: '',
  salary: '',
  hideClosed: false,
};

const keys = [
  'fit',
  'watch',
  'size',
  'source',
  'test',
  'tech',
  'region',
  'years',
  'salary',
] as const;
const inList = (list: readonly string[], value: string) => (list.includes(value) ? value : '');

export function filtersFromParams(params: URLSearchParams): PostingFilters {
  const read = (key: (typeof keys)[number]) => params.get(key) ?? '';
  return {
    fit: inList(fitLevels, read('fit')),
    watch: inList(watchKinds, read('watch')),
    size: inList(companySizes, read('size')),
    source: inList(postingSources, read('source')),
    test: inList(testStatuses, read('test')),
    tech: read('tech'),
    region: inList(regions, read('region')),
    years: /^\d{1,2}$/.test(read('years')) ? read('years') : '',
    salary: /^\d{1,7}$/.test(read('salary')) ? read('salary') : '',
    hideClosed: params.get('hideClosed') === '1',
  };
}

export function filtersToParams(filters: PostingFilters, current: URLSearchParams) {
  const next = new URLSearchParams(current);
  for (const key of keys) {
    if (filters[key]) next.set(key, filters[key]);
    else next.delete(key);
  }
  if (filters.hideClosed) next.set('hideClosed', '1');
  else next.delete('hideClosed');
  return next;
}

export const isEmptyFilters = (filters: PostingFilters) =>
  keys.every((key) => filters[key] === '') && !filters.hideClosed;

/** The technology names in the rows, each spelled as first seen, A to Z. */
export function techOptions(rows: readonly Application[]) {
  const seen = new Map<string, string>();
  for (const row of rows) {
    for (const name of row.technologies ?? []) {
      if (!seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

const inRegion = (location: string | null | undefined, region: (typeof regions)[number]) => {
  const text = (location ?? '').toLowerCase();
  return regionWords[region].some((word) => text.includes(word));
};

/** The posting accepts `years` of experience. A posting that gives no years at all is kept: it is not known to refuse. */
function acceptsYears(row: Application, years: number) {
  const { minYears: min, maxYears: max } = row;
  if ((min === null || min === undefined) && (max === null || max === undefined)) return true;
  return (
    (min === null || min === undefined || min <= years) &&
    (max === null || max === undefined || years <= max)
  );
}

/** The posting pays at least `salary` at the top end. A posting with no salary figure is kept: it is not known to fall short. */
function paysAtLeast(row: Application, salary: number) {
  const top = row.salaryMax ?? row.salaryMin;
  return top === null || top === undefined || top >= salary;
}

export function applyFilters(
  rows: readonly Application[],
  filters: PostingFilters,
  today?: string,
  time?: string,
) {
  const tech = filters.tech.toLowerCase();
  return rows.filter((row) => {
    if (filters.fit && row.fit !== filters.fit) return false;
    if (filters.watch && row.watch !== filters.watch) return false;
    if (filters.size && (row.companySize ?? 'unknown') !== filters.size) return false;
    if (filters.source && (row.source ?? 'other') !== filters.source) return false;
    if (filters.test && (row.testStatus ?? 'unknown') !== filters.test) return false;
    if (tech && !(row.technologies ?? []).some((name) => name.toLowerCase() === tech)) return false;
    if (filters.region && !inRegion(row.location, filters.region as (typeof regions)[number]))
      return false;
    if (filters.years && !acceptsYears(row, Number(filters.years))) return false;
    if (filters.salary && !paysAtLeast(row, Number(filters.salary))) return false;
    if (filters.hideClosed && closingState(row, today, time) === 'closed') return false;
    return true;
  });
}
