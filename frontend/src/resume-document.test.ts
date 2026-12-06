import { expect, test } from 'vitest';

import type { BrandingLink } from './branding-data';
import type { Career } from './career-data';
import type { Certification } from './certification-data';
import type { Education } from './education-data';
import type { Project } from './project-data';
import {
  buildResume,
  type ResumeData,
  resumeHtml,
  resumeMarkdown,
  type ResumeSectionKey,
  type ResumeSelection,
} from './resume-document';
import type { Skill } from './skill-data';
import { must } from './test/must';

// All data here is made up for the test.

const career: Career = {
  id: 1,
  company: 'Hanbit Soft',
  department: 'Backend',
  position: 'Senior',
  employmentType: 'full_time',
  startDate: '2020-03-02',
  endDate: null,
  duties: 'Built settlement batches\nRan on-call',
  achievements: null,
};
const project: Project = {
  id: 2,
  name: 'Settlement <v2> & more',
  organization: null,
  careerId: 1,
  startDate: '2024-05-01',
  endDate: '2024-12-31',
  role: 'Lead',
  summary: 'Moved month-end settlement to a batch',
  contributions: null,
  skillIds: [3, 99],
  repositoryUrl: null,
  serviceUrl: null,
};
const education: Education = {
  id: 4,
  school: 'Seoul Univ',
  major: 'CS',
  degree: 'bachelor',
  status: 'graduated',
  startDate: '2012-03-02',
  endDate: '2016-02-20',
  gpa: 3.8,
  gpaScale: 4.5,
  memo: null,
};
const certification: Certification = {
  id: 5,
  name: 'Engineer Information Processing',
  issuer: 'HRDK',
  acquiredDate: '2019-05-17',
  expiryDate: null,
  score: null,
  memo: null,
};
const skill: Skill = {
  id: 3,
  name: 'TypeScript',
  category: 'language',
  proficiency: 4,
  memo: null,
};

const brandingLink: BrandingLink = {
  id: 8,
  platform: 'github',
  label: 'My <GitHub>',
  url: 'https://github.com/example',
  sortOrder: 0,
};

const data: ResumeData = {
  careers: [career],
  projects: [project],
  educations: [education],
  certifications: [certification],
  skills: [skill],
  brandingLinks: [brandingLink],
};

const pick = (ids: Partial<Record<ResumeSectionKey, number[]>>): ResumeSelection => ({
  careers: new Set(ids.careers),
  projects: new Set(ids.projects),
  educations: new Set(ids.educations),
  certifications: new Set(ids.certifications),
  skills: new Set(ids.skills),
  brandingLinks: new Set(ids.brandingLinks),
});

test('only the chosen items are built, and sections with nothing chosen are left out', () => {
  const sections = buildResume(data, pick({ projects: [2], skills: [3] }));
  expect(sections.map((s) => s.key)).toEqual(['projects', 'skills']);
  const entry = must(must(sections[0]).entries[0]);
  expect(entry.heading).toBe('Settlement <v2> & more');
  // The linked career gives the company; an unknown skill id is ignored.
  expect(entry.meta).toEqual(['May 1, 2024 – Dec 31, 2024', 'Hanbit Soft · Lead']);
  expect(entry.tags).toEqual(['TypeScript']);
  expect(entry.blocks).toEqual([
    { label: 'Summary', text: 'Moved month-end settlement to a batch' },
  ]);
  expect(buildResume(data, pick({}))).toEqual([]);
});

test('skills are listed by level, Expert first, each with its category and level', () => {
  const go: Skill = { id: 5, name: 'Go', category: 'language', proficiency: 5, memo: null };
  const pg: Skill = { id: 6, name: 'PostgreSQL', category: 'database', proficiency: 2, memo: null };
  const sections = buildResume({ ...data, skills: [pg, skill, go] }, pick({ skills: [3, 5, 6] }));
  expect(must(sections[0]).entries.map((e) => [e.heading, e.meta])).toEqual([
    ['Go', ['Language', 'Expert']],
    ['TypeScript', ['Language', 'Advanced']],
    ['PostgreSQL', ['Database', 'Basic']],
  ]);
});

test('Markdown has one heading per section and entry, and skips blocks that were not filled in', () => {
  expect(resumeMarkdown(buildResume(data, pick({ careers: [1], educations: [4] })))).toBe(
    [
      '# Resume',
      '',
      '## Career',
      '',
      '### Hanbit Soft',
      '',
      '_Mar 2, 2020 – Present · Backend · Senior · Full-time_',
      '',
      '**Duties**',
      '',
      'Built settlement batches\nRan on-call',
      '',
      '## Education',
      '',
      '### Seoul Univ',
      '',
      '_Bachelor, CS · Graduated · Mar 2, 2012 – Feb 20, 2016 · GPA 3.8 / 4.5_',
      '',
    ].join('\n'),
  );
  expect(resumeMarkdown([])).toBe('# Resume\n');
});

test('project links reach the preview data, Markdown and print page, only the ones set', () => {
  const linked: Project = {
    ...project,
    repositoryUrl: 'https://github.com/acme/pay?a=1&b=2',
    serviceUrl: null,
  };
  const sections = buildResume({ ...data, projects: [linked] }, pick({ projects: [2] }));
  expect(must(must(sections[0]).entries[0]).links).toEqual([
    { label: 'Repository', url: 'https://github.com/acme/pay?a=1&b=2' },
  ]);
  const markdown = resumeMarkdown(sections);
  expect(markdown).toContain('**Repository**: <https://github.com/acme/pay?a=1&b=2>');
  expect(markdown).not.toContain('Website');
  const html = resumeHtml(sections);
  expect(html).toContain(
    '<a href="https://github.com/acme/pay?a=1&amp;b=2" rel="noopener noreferrer">',
  );
  expect(html).not.toContain('Website');
  // A project with no links adds nothing, and a non-web address stays plain text.
  expect(resumeMarkdown(buildResume(data, pick({ projects: [2] })))).not.toContain('Repository');
  const odd = buildResume(
    { ...data, projects: [{ ...project, repositoryUrl: 'javascript:alert(1)' }] },
    pick({ projects: [2] }),
  );
  expect(resumeHtml(odd)).not.toContain('<a href');
});

test('the print page escapes typed text and sets A4', () => {
  const html = resumeHtml(buildResume(data, pick({ projects: [2] })));
  expect(html).toContain('Settlement &lt;v2&gt; &amp; more');
  expect(html).not.toContain('<v2>');
  expect(html).toContain('size: A4');
  expect(html).toContain('<p>TypeScript</p>');
});

test('the print page keeps each heading with the content after it', () => {
  const html = resumeHtml(buildResume(data, pick({ projects: [2] })));
  expect(html).toMatch(/h2 \{[^}]*break-after: avoid/);
  expect(html).toMatch(/h3 \{[^}]*break-after: avoid/);
});

test('branding links form a Links section in the data, Markdown and print page, only when chosen', () => {
  expect(buildResume(data, pick({ careers: [1] })).map((s) => s.key)).toEqual(['careers']);
  const sections = buildResume(data, pick({ brandingLinks: [8] }));
  expect(sections.map((s) => [s.key, s.title])).toEqual([['brandingLinks', 'Links']]);
  expect(must(must(sections[0]).entries[0])).toMatchObject({
    heading: 'My <GitHub>',
    links: [{ label: 'GitHub', url: 'https://github.com/example' }],
  });
  expect(resumeMarkdown(sections)).toContain(
    '## Links\n\n### My <GitHub>\n\n**GitHub**: <https://github.com/example>',
  );
  const html = resumeHtml(sections);
  expect(html).toContain('<h2>Links</h2>');
  expect(html).toContain('<h3>My &lt;GitHub&gt;</h3>');
  expect(html).toContain('<a href="https://github.com/example" rel="noopener noreferrer">');
});
