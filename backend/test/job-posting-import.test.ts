import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { planImport, planSheets } from '../src/routes/job-posting-import.js';
import {
  classifySheet,
  detectSource,
  findHeader,
  parseDeadline,
  parseSalary,
  parseSheet,
  parseTechnologies,
  parseTest,
  parseYears,
} from '../src/routes/job-posting-import-parse.js';
import { upload } from './attachment-upload.js';
import { must } from './must.js';

// The sample workbook has made-up rows in the layout of the real one: a watch list sheet, one sheet per company size
// with its own headers, a sheet of notes and a sheet of drop-down options. Rebuilt by hand, not from real postings.
const sample = readFileSync(new URL('./fixtures/postings-sample.xlsx', import.meta.url));

/** A pool that answers the saved-links query with the given links and refuses everything else. */
function poolWithSaved(saved: string[] = []) {
  const refuse = async () => {
    throw new Error('this request should not reach a connection');
  };
  return {
    query: async () => ({ rows: saved.map((posting_url) => ({ posting_url })) }),
    connect: refuse,
  } as unknown as Pool;
}

type Report = {
  committed: boolean;
  sheets: {
    name: string;
    size: string | null;
    read: boolean;
    importable: number;
    duplicates: number;
    errors: number;
  }[];
  totals: { importable: number; duplicates: number; errors: number; warnings: number };
  errors: { sheet: string; row: number; message: string }[];
  duplicates: { sheet: string; message: string }[];
};

test('sheet names give the company size, and the notes and options sheets are skipped', () => {
  assert.deepEqual(classifySheet('관심·유사 기업'), { size: 'unknown', watchList: true });
  assert.deepEqual(classifySheet('대기업'), { size: 'large', watchList: false });
  assert.deepEqual(classifySheet('중견기업'), { size: 'mid_sized', watchList: false });
  assert.deepEqual(classifySheet('중소·스타트업'), { size: 'small', watchList: false });
  assert.equal(classifySheet('확인 메모'), 'ignored');
  assert.equal(classifySheet('드롭다운 옵션'), 'ignored');
  assert.equal(classifySheet('Sheet1'), 'unknown');
});

test('the header row is found by name, whatever its place and spelling', () => {
  const found = findHeader([['title'], ['회사 (그룹)', '회사', '공고 링크', '연봉(만원)']]);
  assert.deepEqual(found, {
    row: 1,
    columns: { companyGroup: 0, companyName: 1, postingUrl: 2, salary: 3 },
  });
  assert.equal(findHeader([['회사', '포지션']]), undefined);
});

test('deadlines: date and time, rolling, check the posting, and text that is not understood', () => {
  assert.deepEqual(parseDeadline('2026-12-31 18:00'), {
    deadlineKind: 'date',
    deadline: '2026-12-31',
    deadlineTime: '18:00',
  });
  assert.deepEqual(parseDeadline('2026.1.5'), {
    deadlineKind: 'date',
    deadline: '2026-01-05',
    deadlineTime: null,
  });
  assert.equal(parseDeadline(new Date(Date.UTC(2026, 11, 20, 9, 30))).deadlineTime, '09:30');
  assert.equal(parseDeadline('상시').deadlineKind, 'rolling');
  assert.equal(parseDeadline('상시채용').deadlineKind, 'rolling');
  assert.equal(parseDeadline('공고 확인').deadlineKind, 'check_posting');
  assert.deepEqual(parseDeadline(null), {
    deadlineKind: 'date',
    deadline: null,
    deadlineTime: null,
  });
  const unclear = parseDeadline('2026-02-30');
  assert.equal(unclear.deadlineKind, 'check_posting');
  assert.match(unclear.warning ?? '', /not understood/);
});

test('a text deadline keeps its time, midnight included (#477)', () => {
  const midnight = { deadlineKind: 'date', deadline: '2026-12-31', deadlineTime: '00:00' };
  assert.deepEqual(parseDeadline('2026-12-31 00:00'), midnight);
  assert.deepEqual(parseDeadline('2026-12-31 0:00'), midnight);
  assert.deepEqual(parseDeadline('2026.12.31 (목) 00:00'), midnight);
  assert.equal(parseDeadline('2026-12-31 23:59').deadlineTime, '23:59');
  // Not a clock time: the day stays and the time is left out.
  assert.equal(parseDeadline('2026-12-31 24:00').deadlineTime, null);
  assert.equal(parseDeadline('2026-12-31').deadlineTime, null);
});

test('a date cell keeps a time of day; one at exactly midnight cannot be told from a date-only cell (#477)', () => {
  assert.equal(parseDeadline(new Date(Date.UTC(2026, 11, 31, 18, 0))).deadlineTime, '18:00');
  assert.equal(parseDeadline(new Date(Date.UTC(2026, 11, 31, 0, 1))).deadlineTime, '00:01');
  // The workbook stores both as the same number, so a whole-day cell means "open all day".
  assert.deepEqual(parseDeadline(new Date(Date.UTC(2026, 11, 31))), {
    deadlineKind: 'date',
    deadline: '2026-12-31',
    deadlineTime: null,
  });
});

test('required experience becomes a range', () => {
  assert.deepEqual(parseYears('경력 3~10년'), { minYears: 3, maxYears: 10 });
  assert.deepEqual(parseYears('3년 이상'), { minYears: 3, maxYears: null });
  assert.deepEqual(parseYears('5년 이하'), { minYears: null, maxYears: 5 });
  assert.deepEqual(parseYears('경력 무관'), { minYears: null, maxYears: null });
});

test('salary in man-won becomes a range; other text is kept as text only', () => {
  assert.deepEqual(parseSalary('4,000~6,000만원'), { salaryMin: 4000, salaryMax: 6000 });
  assert.deepEqual(parseSalary('5,000만원 이상'), { salaryMin: 5000, salaryMax: null });
  assert.deepEqual(parseSalary('협의'), { salaryMin: null, salaryMax: null });
});

test('technologies are split into tags, and the source comes from the link', () => {
  assert.deepEqual(parseTechnologies('Spring, MySQL / Redis · Kafka'), [
    'Spring',
    'MySQL',
    'Redis',
    'Kafka',
  ]);
  assert.equal(detectSource('https://www.wanted.co.kr/wd/1'), 'wanted');
  assert.equal(detectSource('https://www.jobkorea.co.kr/x'), 'jobkorea');
  assert.equal(detectSource('https://www.saramin.co.kr/x'), 'other');
  assert.equal(detectSource('https://careers.example.org/3'), 'company_site');
  assert.equal(detectSource(null), 'other');
});

test('a sheet with no header row is reported, not guessed at', () => {
  assert.equal(parseSheet({ sheet: '대기업', data: [['a', 'b']] }).state, 'no-header');
  assert.equal(parseSheet({ sheet: '확인 메모', data: [] }).state, 'ignored');
});

test('the preview reads every posting sheet and reports each one', async () => {
  const { status, data } = await upload(poolWithSaved(), '/api/job-posting-import', {
    name: '공고.xlsx',
    bytes: sample,
  });
  assert.equal(status, 200);
  const report = data as unknown as Report;
  assert.equal(report.committed, false);
  assert.deepEqual(
    report.sheets.map((s) => [s.name, s.size, s.read, s.importable, s.duplicates, s.errors]),
    [
      ['관심·유사 기업', 'unknown', true, 2, 0, 0],
      ['대기업', 'large', true, 1, 1, 1],
      ['중견기업', 'mid_sized', true, 2, 0, 0],
      ['중소·스타트업', 'small', true, 1, 0, 0],
      ['확인 메모', null, false, 0, 0, 0],
      ['드롭다운 옵션', null, false, 0, 0, 0],
    ],
  );
  assert.deepEqual(report.totals, { importable: 6, duplicates: 1, errors: 1, warnings: 1 });
  // The posting in two sheets shows once, as a duplicate of the first sheet.
  assert.deepEqual(report.duplicates, [
    { sheet: '대기업', row: 3, company: '예시전자', message: 'Also in sheet "관심·유사 기업"' },
  ]);
  assert.deepEqual(report.errors, [
    { sheet: '대기업', row: 5, company: '', message: 'Company name is required' },
  ]);
});

test('a link that is already saved is a duplicate and is not imported again', async () => {
  const { data } = await upload(
    poolWithSaved(['https://example.com/jobs/4']),
    '/api/job-posting-import',
    {
      name: '공고.xlsx',
      bytes: sample,
    },
  );
  const report = data as unknown as Report;
  assert.equal(report.totals.importable, 5);
  assert.equal(report.totals.duplicates, 2);
  assert.ok(report.duplicates.some((item) => item.message === 'Already saved'));
});

test('a file that is not a workbook, no file, and a bad commit flag are refused', async () => {
  const pool = poolWithSaved();
  const text = await upload(pool, '/api/job-posting-import', {
    name: 'a.xlsx',
    bytes: Buffer.from('hello'),
  });
  assert.equal(text.status, 400);
  assert.equal(text.data['error'], 'The file must be an .xlsx workbook');
  const broken = await upload(pool, '/api/job-posting-import', {
    name: 'a.xlsx',
    bytes: Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('not a zip')]),
  });
  assert.equal(broken.status, 400);
  assert.equal(broken.data['error'], 'The file is not a readable .xlsx workbook');
  const none = await upload(pool, '/api/job-posting-import', undefined);
  assert.equal(none.status, 400);
  const flag = await upload(pool, '/api/job-posting-import?commit=yes', {
    name: 'a.xlsx',
    bytes: sample,
  });
  assert.equal(flag.status, 400);
  assert.equal(flag.data['error'], 'commit must be true or false');
});

test('the kept row of a posting in two sheets takes what the other sheet knows', async () => {
  const plan = await planImport(poolWithSaved() as never, sample);
  const kept = plan.fresh.find((item) => item.input.postingUrl === 'https://example.com/jobs/1');
  assert.ok(kept);
  // From the watch list: the watch kind and the deadline kind. From the large-company sheet: everything else.
  assert.equal(kept.input.watch, 'interest');
  assert.equal(kept.input.deadlineKind, 'rolling');
  assert.equal(kept.input.companySize, 'large');
  assert.equal(kept.input.companyGroup, '예시그룹');
  assert.deepEqual(
    [kept.input.minYears, kept.input.maxYears, kept.input.salaryMin, kept.input.salaryMax],
    [3, 10, 4000, 6000],
  );
  assert.equal(kept.input.testStatus, 'has_test');
});

test('a repeated unit, open ends and other separators give the right years (#523)', () => {
  const cases: [string, number | null, number | null][] = [
    ['경력 3년 ~ 7년', 3, 7],
    ['3년차~7년차', 3, 7],
    ['3-5년', 3, 5],
    ['3년 이상 7년 이하', 3, 7],
    ['5년↑', 5, null],
    ['5년+', 5, null],
    ['3년~', 3, null],
    ['~7년', null, 7],
    ['경력 5년', 5, 5],
  ];
  for (const [raw, minYears, maxYears] of cases) {
    assert.deepEqual(parseYears(raw), { minYears, maxYears }, raw);
  }
});

test('salary ranges with a repeated unit and 억 become man-won (#523)', () => {
  const cases: [string, number | null, number | null][] = [
    ['6,000만원 ~ 8,000만원', 6000, 8000],
    ['8,000만원~1억원', 8000, 10_000],
    ['8,000~1억', 8000, 10_000],
    ['1억 2,000만원', 12_000, 12_000],
    ['1억 ~ 1억 5천만원', 10_000, 15_000],
    ['1~2억', 10_000, 20_000],
    ['1.5억 이상', 15_000, null],
    ['6천~8천만원', 6000, 8000],
    ['5~6천만원', 5000, 6000],
    ['5,000만원+', 5000, null],
    ['5,000만원↑', 5000, null],
    ['7,000만원 이하', null, 7000],
  ];
  for (const [raw, salaryMin, salaryMax] of cases) {
    assert.deepEqual(parseSalary(raw), { salaryMin, salaryMax }, raw);
  }
});

test('a number that was not used leaves the range empty with a warning (#523)', () => {
  for (const raw of ['3년 6개월', 'Java 8, 경력 3년', '7년 ~ 3년', '2026년 입사', '3']) {
    const { warning, ...range } = parseYears(raw);
    assert.deepEqual(range, { minYears: null, maxYears: null }, raw);
    assert.match(warning ?? '', /^Experience ".+" has a number that was not understood/, raw);
  }
  for (const raw of ['5,000만원 (성과급 10%)', '1억 10%', '60,000 USD', '8,000만원 ~ 6,000만원']) {
    const { warning, ...range } = parseSalary(raw);
    assert.deepEqual(range, { salaryMin: null, salaryMax: null }, raw);
    assert.match(warning ?? '', /^Salary ".+" has a number that was not understood/, raw);
  }
  const sheet = parseSheet({
    sheet: '대기업',
    data: [
      ['회사', '공고 링크', '요구 경력', '연봉'],
      ['예시', 'https://example.com/w', '3년 6개월', '60,000 USD'],
    ],
  });
  assert.equal(sheet.state === 'read' ? sheet.rows[0]?.warnings.length : 0, 2);
});

test('only a negation next to the test word means no test (#523)', () => {
  const cases: Record<string, ReturnType<typeof parseTest>> = {
    '서류 → 코딩테스트 → 실무면접': 'has_test',
    '과제 전형, 직무 인터뷰': 'has_test',
    '실무 테스트': 'has_test',
    '직무시험 → 면접': 'has_test',
    '코딩테스트 없음 → 과제': 'has_test',
    '코딩테스트 있음': 'has_test',
    '코딩테스트 없음': 'none',
    '코딩테스트 없음, 실무면접 2회': 'none',
    '코딩테스트/과제 없음': 'none',
    '시험: 무': 'none',
    '시험 (없음)': 'none',
    '서류 → 무시험 → 면접': 'none',
    '서류 → 실무면접': 'unknown',
  };
  for (const [raw, expected] of Object.entries(cases)) assert.equal(parseTest(raw), expected, raw);
  assert.equal(parseTest(null), 'unknown');
});

/** Two sheets that hold the same posting, and a second posting that must not be affected. */
const twoSheets = (first: [string, string], second: [string, string]) => {
  const header = ['회사', '공고 링크', '요구 경력', '연봉'];
  return [
    { sheet: '대기업', data: [header, ['예시', 'https://example.com/same', ...first]] },
    {
      sheet: '중견기업',
      data: [
        header,
        ['예시', 'https://example.com/same', ...second],
        ['다른회사', 'https://example.com/other', '', ''],
      ],
    },
  ];
};
const rangeOf = ({ input }: Awaited<ReturnType<typeof planSheets>>['fresh'][number]) => [
  input.minYears,
  input.maxYears,
  input.salaryMin,
  input.salaryMax,
];

test('ranges of the same posting in two sheets are taken as pairs, and a conflict is reported (#523)', async () => {
  const conflict = await planSheets(
    poolWithSaved() as never,
    twoSheets(['5년 이상', '8,000만원 이상'], ['3년 이하', '6,000만원 이하']),
  );
  assert.equal(conflict.fresh.length, 2);
  assert.deepEqual(rangeOf(must(conflict.fresh[0])), [5, null, 8000, null]);
  assert.deepEqual(
    conflict.warnings.map((item) => [item.sheet, item.row, item.message]),
    [
      ['중견기업', 2, 'Experience differs from sheet "대기업"; the range of "대기업" was kept'],
      ['중견기업', 2, 'Salary differs from sheet "대기업"; the range of "대기업" was kept'],
    ],
  );

  const filled = await planSheets(
    poolWithSaved() as never,
    twoSheets(['', ''], ['3년 이하', '6,000~8,000만원']),
  );
  assert.deepEqual(rangeOf(must(filled.fresh[0])), [null, 3, 6000, 8000]);
  assert.deepEqual(filled.warnings, []);
});

test('a long run of digits or test words is read in one pass (#523)', () => {
  const start = performance.now();
  for (const part of ['1', '1,', '1 ', '1억 ', '1억 1', ' ', '코딩 ', '무 ']) {
    const raw = part.repeat(100_000);
    parseYears(raw);
    parseSalary(raw);
    parseTest(raw);
  }
  assert.ok(performance.now() - start < 3000);
});
