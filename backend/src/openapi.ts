// The API's operation table. The document is built by the managed standard/openapi.ts from Zod schemas
// (z.toJSONSchema). `npm run openapi -w backend` writes docs/openapi.json; a test fails when it is out of date or
// when the table and the registered routes differ.
import { aiDraftInput } from './routes/ai-draft.js';
import { applicationFormTextInput } from './routes/application-forms.js';
import { applicationProjectsInput } from './routes/application-projects.js';
import { applicationInput } from './routes/applications.js';
import { brandingLinkInput } from './routes/branding-links.js';
import { careerInput } from './routes/careers.js';
import { certificationInput } from './routes/certifications.js';
import {
  companyThemeExtractInput,
  companyThemeExtractResponse,
  companyThemeInput,
  companyThemeListResponse,
  companyThemeReadResponse,
  companyThemeResponse,
} from './routes/company-themes.js';
import { questionsInput } from './routes/cover-letter-questions.js';
import { importFile } from './routes/data.js';
import { educationInput } from './routes/educations.js';
import { homeInput, homeResponse } from './routes/home.js';
import { interviewInput } from './routes/interviews.js';
import { importQuery } from './routes/job-posting-import.js';
import { projectInput } from './routes/projects.js';
import { resumeDraftInput } from './routes/resume-drafts.js';
import { searchQuery } from './routes/search.js';
import {
  followUpDoneInput,
  searchNoteInput,
  searchNoteListResponse,
  searchNoteResponse,
} from './routes/search-notes.js';
import { shareLinkInput } from './routes/share.js';
import { skillInput } from './routes/skills.js';
import {
  tailoringInput,
  tailoringReadInput,
  tailoringReadResponse,
  tailoringResponse,
} from './routes/tailor.js';
import {
  resumeVariantInput,
  resumeVariantListResponse,
  resumeVariantResponse,
} from './routes/tailor-variants.js';
import { webPageReadInput, webPageReadResponse } from './routes/web-page.js';
import { levelOperations } from './standard/level.js';
import { buildOpenApi, type Operation } from './standard/openapi.js';

// Every registered route must appear here exactly once (checked when building).
// Every route that reads an id or a body also answers 400 when validation fails.
export const operations: Record<string, Operation> = {
  'GET /api/health': {
    summary: 'Check the server and database connection',
    status: [200, 503],
    public: true,
  },
  'GET /api/me': { summary: 'Get the signed-in user', status: [200, 401, 503] },
  'GET /api/settings': {
    summary:
      "Read the signed-in user's time zone, weight unit and currency (saved: false until they save)",
    status: [200],
  },
  'PUT /api/settings': {
    summary: "Save the signed-in user's time zone, weight unit and currency",
    status: [200, 400],
  },
  'GET /api/data/export': { summary: 'Export every record as one JSON file', status: [200] },
  'POST /api/data/import': {
    summary:
      'Replace all of your records with the ones in an export file, or change nothing; turns off your active share links and answers how many',
    body: ['DataExport', importFile],
    status: [200, 400],
  },
  'GET /api/branding-links': { summary: 'List branding links in the chosen order', status: [200] },
  'POST /api/branding-links': {
    summary: 'Add a branding link (SNS or web address)',
    body: ['BrandingLink', brandingLinkInput],
    status: [201, 400],
  },
  'PUT /api/branding-links/:id': {
    summary: 'Replace a branding link',
    body: ['BrandingLink', brandingLinkInput],
    status: [200, 400, 404],
  },
  'DELETE /api/branding-links/:id': { summary: 'Delete a branding link', status: [204, 400, 404] },
  'GET /api/dashboard': {
    summary:
      'Summarize item counts, upcoming deadlines, expiring certifications and recent changes',
    status: [200],
  },

  'GET /api/educations': { summary: 'List educations, newest start first', status: [200] },
  'GET /api/educations/:id': { summary: 'Read one education', status: [200, 400, 404] },
  'POST /api/educations': {
    summary: 'Add an education',
    body: ['Education', educationInput],
    status: [201, 400],
  },
  'PUT /api/educations/:id': {
    summary: 'Replace an education',
    body: ['Education', educationInput],
    status: [200, 400, 404],
  },
  'DELETE /api/educations/:id': { summary: 'Delete an education', status: [204, 400, 404] },

  'GET /api/careers': { summary: 'List careers, newest start first', status: [200] },
  'GET /api/careers/:id': { summary: 'Read one career', status: [200, 400, 404] },
  'POST /api/careers': {
    summary: 'Add a career',
    body: ['Career', careerInput],
    status: [201, 400],
  },
  'PUT /api/careers/:id': {
    summary: 'Replace a career',
    body: ['Career', careerInput],
    status: [200, 400, 404],
  },
  'DELETE /api/careers/:id': { summary: 'Delete a career', status: [204, 400, 404] },

  'GET /api/projects': { summary: 'List projects, newest start first', status: [200] },
  'GET /api/projects/:id': {
    summary: 'Read one project with its skill ids',
    status: [200, 400, 404],
  },
  'POST /api/projects': {
    summary: 'Add a project',
    body: ['Project', projectInput],
    status: [201, 400],
  },
  'PUT /api/projects/:id': {
    summary: 'Replace a project',
    body: ['Project', projectInput],
    status: [200, 400, 404],
  },
  'DELETE /api/projects/:id': { summary: 'Delete a project', status: [204, 400, 404] },

  'GET /api/search': {
    summary:
      'Search education, careers, projects, skills, certifications and job applications for every word of q (1-100 characters, ignoring case); at most 20 records, newest first; answers { results } of { title, href, kind, snippet }',
    query: searchQuery,
    status: [200, 400],
  },

  'GET /api/skills': { summary: 'List skills by category, strongest first', status: [200] },
  'GET /api/skills/:id': {
    summary: 'Read one skill with the projects that used it',
    status: [200, 400, 404],
  },
  'POST /api/skills': {
    summary: 'Add a skill',
    body: ['Skill', skillInput],
    status: [201, 400, 409],
  },
  'PUT /api/skills/:id': {
    summary: 'Replace a skill',
    body: ['Skill', skillInput],
    status: [200, 400, 404, 409],
  },
  'DELETE /api/skills/:id': { summary: 'Delete a skill', status: [204, 400, 404] },

  'GET /api/certifications': { summary: 'List certifications, newest first', status: [200] },
  'GET /api/certifications/:id': { summary: 'Read one certification', status: [200, 400, 404] },
  'POST /api/certifications/import-cert-manager': {
    summary:
      'Copy the earned certifications of Cert Manager: new ones are added, ones already imported are updated, manual ones are untouched',
    status: [200, 503],
  },
  'POST /api/certifications': {
    summary: 'Add a certification',
    body: ['Certification', certificationInput],
    status: [201, 400],
  },
  'PUT /api/certifications/:id': {
    summary: 'Replace a certification',
    body: ['Certification', certificationInput],
    status: [200, 400, 404],
  },
  'DELETE /api/certifications/:id': { summary: 'Delete a certification', status: [204, 400, 404] },

  'GET /api/applications': {
    summary: 'List job applications by status and deadline',
    status: [200],
  },
  'GET /api/applications/:id': { summary: 'Read one application', status: [200, 400, 404] },
  'POST /api/applications': {
    summary:
      'Add a job application, or a posting being considered (status considering); a posting link already stored answers 409',
    body: ['Application', applicationInput],
    status: [201, 400, 409],
  },
  'PUT /api/applications/:id': {
    summary:
      'Replace a job application; the posting fields a body leaves out keep their stored values',
    body: ['Application', applicationInput],
    status: [200, 400, 404, 409],
  },
  'DELETE /api/applications/:id': { summary: 'Delete a job application', status: [204, 400, 404] },

  'GET /api/applications/:id/delete-summary': {
    summary:
      'Count what is deleted with an application: questions, interviews, requirements, tailored resume versions and highlighted projects',
    status: [200, 400, 404],
  },
  'GET /api/applications/:id/status-history': {
    summary: 'List the hiring stage changes of an application, oldest first, each with its day',
    status: [200, 400, 404],
  },
  'GET /api/cover-letter-answers': {
    summary:
      'Search earlier cover letter questions and answers by text (q), leaving out one application (exclude)',
    status: [200, 400],
  },
  'GET /api/applications/:id/questions': {
    summary: 'List the cover letter questions of an application',
    status: [200, 400, 404],
  },
  'PUT /api/applications/:id/questions': {
    summary:
      'Replace the whole question list of an application; questions left out are deleted, entries with an id are updated',
    body: ['CoverLetterQuestions', questionsInput],
    status: [200, 400, 404, 409],
  },
  'DELETE /api/applications/:id/questions/:questionId': {
    summary: 'Delete one cover letter question',
    status: [204, 400, 404],
  },

  'GET /api/applications/:id/interviews': {
    summary: 'List the interviews of an application, in the order they happen',
    status: [200, 400, 404],
  },
  'POST /api/applications/:id/interviews': {
    summary: 'Add an interview (day and time in Asia/Seoul) to an application',
    body: ['Interview', interviewInput],
    status: [201, 400, 404],
  },
  'PUT /api/applications/:id/interviews/:interviewId': {
    summary: 'Replace an interview of an application',
    body: ['Interview', interviewInput],
    status: [200, 400, 404],
  },
  'DELETE /api/applications/:id/interviews/:interviewId': {
    summary: 'Delete one interview of an application',
    status: [204, 400, 404],
  },

  'POST /api/job-posting-import': {
    summary:
      'Read the job posting workbook (multipart form with one "file" field, .xlsx, at most 5 MB). Every posting sheet becomes `considering` applications; a link that is already saved or is in two sheets counts once as a duplicate. Without commit it only reports; with commit=true it saves every valid row in one transaction and leaves out the rows with errors',
    query: importQuery,
    status: [200, 400],
  },
  'GET /api/certifications/:id/attachments': {
    summary: 'List the files attached to a certification (names and sizes, not the bytes)',
    status: [200, 400, 404],
  },
  'POST /api/certifications/:id/attachments': {
    summary:
      'Attach a file to a certification: multipart form with one "file" field, PDF, PNG, JPEG or WebP, at most 5 MB',
    status: [201, 400, 404],
  },
  'GET /api/projects/:id/attachments': {
    summary: 'List the files attached to a project (names and sizes, not the bytes)',
    status: [200, 400, 404],
  },
  'POST /api/projects/:id/attachments': {
    summary:
      'Attach a file to a project: multipart form with one "file" field, PDF, PNG, JPEG or WebP, at most 5 MB',
    status: [201, 400, 404],
  },
  'GET /api/educations/:id/attachments': {
    summary: 'List the files attached to an education (names, sizes and kind, not the bytes)',
    status: [200, 400, 404],
  },
  'POST /api/educations/:id/attachments': {
    summary:
      'Attach a file to an education: multipart form with one "file" field (PDF, PNG, JPEG or WebP, at most 5 MB) and ?kind=graduation_certificate or transcript; replaces the file of that kind',
    status: [201, 400, 404],
  },
  'GET /api/attachments/:id': {
    summary: 'Download an attached file',
    status: [200, 400, 404],
    produces: 'application/pdf, image/png, image/jpeg or image/webp',
  },
  'DELETE /api/attachments/:id': { summary: 'Delete an attached file', status: [204, 400, 404] },

  'POST /api/ai-draft': {
    summary:
      "Draft application answers with the AI: relays shared-ai's server-sent event stream (start, text, tool_call, tool_result, limit, error, done). 503 when the AI service is not connected, 429 when it is busy, 502 when it cannot be reached or refuses the service token",
    body: ['AiDraft', aiDraftInput],
    status: [200, 400, 429, 502, 503],
    produces: 'text/event-stream',
  },
  'POST /api/web-page/read': {
    summary:
      'Read a public web page for a job posting or a company homepage: readable text and title, plus the theme color, stylesheets and inline style blocks for a homepage. Refuses private and internal addresses; needsPastedText is true when the page has too little text (JavaScript-only or blocked). 422 for a page that cannot be read, 504 on a time limit',
    body: ['WebPageRead', webPageReadInput],
    response: ['WebPageReadResult', webPageReadResponse],
    status: [200, 400, 422, 429, 502, 504],
  },
  'GET /api/applications/:id/tailoring': {
    summary:
      "The saved posting requirements of an application (tailoring is null before the first save) and the application's posting link",
    response: ['Tailoring', tailoringResponse],
    status: [200, 400, 404],
  },
  'POST /api/applications/:id/tailoring/read': {
    summary:
      "Read the application's posting link (or take pasted text) and ask the AI for requirements, preferred qualifications and duties. Nothing is saved. 400 without a link or text, 422 when the page cannot be read, 502 when the AI answer is not usable, 503 without the AI service",
    body: ['TailoringRead', tailoringReadInput],
    response: ['TailoringReadResult', tailoringReadResponse],
    status: [200, 400, 404, 422, 429, 502, 503],
  },
  'PUT /api/applications/:id/tailoring': {
    summary: 'Save the edited posting requirements of an application (replaces the earlier ones)',
    body: ['TailoringSave', tailoringInput],
    response: ['Tailoring', tailoringResponse],
    status: [200, 400, 404],
  },
  'GET /api/applications/:id/resume-variants': {
    summary: 'The tailored resume variants of an application, newest first',
    response: ['ResumeVariantList', resumeVariantListResponse],
    status: [200, 400, 404],
  },
  'POST /api/applications/:id/resume-variants': {
    summary:
      'Save a tailored resume variant (Markdown) with its coverage report as a new version. A coverage item that points at an unknown project, or one marked not covered that has a project or a resume line, is refused',
    body: ['ResumeVariant', resumeVariantInput],
    response: ['ResumeVariantOne', resumeVariantResponse],
    status: [201, 400, 404],
  },
  'PUT /api/applications/:id/resume-variants/:variantId': {
    summary: 'Replace the text and coverage report of a saved variant',
    body: ['ResumeVariant', resumeVariantInput],
    response: ['ResumeVariantOne', resumeVariantResponse],
    status: [200, 400, 404],
  },
  'DELETE /api/applications/:id/resume-variants/:variantId': {
    summary: 'Delete a saved variant',
    status: [204, 400, 404],
  },
  'GET /api/application-forms': {
    summary: 'List the uploaded application forms with their extracted text (not the file bytes)',
    status: [200],
  },
  'POST /api/application-forms': {
    summary:
      'Upload an application form: multipart form with one "file" field, PDF, PNG, JPEG or WebP, at most 5 MB. A PDF\'s text is extracted; an image or scanned PDF gets empty text',
    status: [201, 400],
  },
  'GET /api/application-forms/:id': {
    summary: 'Read one application form with its extracted text',
    status: [200, 400, 404],
  },
  'PUT /api/application-forms/:id': {
    summary: 'Replace the text of an application form (and optionally its application link)',
    body: ['ApplicationFormText', applicationFormTextInput],
    status: [200, 400, 404],
  },
  'GET /api/application-forms/:id/file': {
    summary: 'Download the uploaded form file',
    status: [200, 400, 404],
    produces: 'application/pdf, image/png, image/jpeg or image/webp',
  },
  'GET /api/application-forms/:id/draft': {
    summary: 'Read the saved AI draft of an application form (empty list when none)',
    status: [200, 400, 404],
  },
  'PUT /api/application-forms/:id/draft': {
    summary: 'Replace the saved draft of an application form: up to 10 question and answer blocks',
    body: ['ResumeDraft', resumeDraftInput],
    status: [200, 400, 404],
  },
  'DELETE /api/application-forms/:id/draft': {
    summary: 'Delete the saved draft of an application form',
    status: [204, 400, 404],
  },
  'DELETE /api/application-forms/:id': {
    summary: 'Delete an application form and its file',
    status: [204, 400, 404],
  },

  'GET /api/applications/:id/projects': {
    summary: 'List the ids of the projects an application highlights, newest project first',
    status: [200, 400, 404],
  },
  'PUT /api/applications/:id/projects': {
    summary: 'Replace the whole list of projects an application highlights',
    body: ['ApplicationProjects', applicationProjectsInput],
    status: [200, 400, 404],
  },

  'GET /api/share/:token': {
    summary:
      'Public, no sign-in: the items a share link names, read-only, with the one company theme (tokens only) and the one tailored resume variant (text only) it names, or null. 404 for an unknown, malformed or revoked token',
    status: [200, 404],
    public: true,
  },
  'GET /api/home': {
    summary:
      'Public, no sign-in: the Home page texts (one-line introduction, introduction, resume) in Markdown',
    status: [200],
    public: true,
    response: ['Home', homeResponse],
  },
  'PUT /api/home': {
    summary: 'Replace the Home page texts; a blank text clears it',
    body: ['HomeInput', homeInput],
    status: [200, 400],
    response: ['Home', homeResponse],
  },
  'GET /api/search-notes': {
    summary: 'List the search notes, newest first, each with its follow-ups',
    response: ['SearchNoteList', searchNoteListResponse],
    status: [200],
  },
  'POST /api/search-notes': {
    summary: 'Add a search note with its follow-ups',
    body: ['SearchNote', searchNoteInput],
    response: ['SearchNoteResult', searchNoteResponse],
    status: [201, 400],
  },
  'PUT /api/search-notes/:id': {
    summary:
      'Replace a search note; follow-ups left out are deleted, ones with an id are updated, ones without are added',
    body: ['SearchNote', searchNoteInput],
    response: ['SearchNoteResult', searchNoteResponse],
    status: [200, 400, 404, 409],
  },
  'PATCH /api/search-notes/:id/follow-ups/:followUpId': {
    summary: 'Tick or untick one follow-up of a search note',
    body: ['SearchNoteFollowUpDone', followUpDoneInput],
    response: ['SearchNoteResult', searchNoteResponse],
    status: [200, 400, 404],
  },
  'DELETE /api/search-notes/:id': {
    summary: 'Delete a search note and its follow-ups',
    status: [204, 400, 404],
  },
  'GET /api/company-themes': {
    summary:
      "List the company themes, newest first; ?applicationId= keeps one application's themes",
    response: ['CompanyThemeList', companyThemeListResponse],
    status: [200, 400],
  },
  'POST /api/company-themes/extract': {
    summary:
      'Read a company homepage, take its colours, font, radius and density, and save them as a theme; a page with no usable colour saves nothing',
    body: ['CompanyThemeExtract', companyThemeExtractInput],
    response: ['CompanyThemeExtractResult', companyThemeExtractResponse],
    status: [200, 400, 404, 422, 429, 502, 504],
  },
  'GET /api/company-themes/:id': {
    summary: 'Read one company theme',
    response: ['CompanyThemeRead', companyThemeReadResponse],
    status: [200, 400, 404],
  },
  'POST /api/company-themes': {
    summary: 'Save a company theme; its colours are repaired to WCAG AA and the changes are listed',
    body: ['CompanyTheme', companyThemeInput],
    response: ['CompanyThemeResult', companyThemeResponse],
    status: [201, 400, 404],
  },
  'PUT /api/company-themes/:id': {
    summary:
      'Replace a company theme; its colours are repaired to WCAG AA and the changes are listed',
    body: ['CompanyTheme', companyThemeInput],
    response: ['CompanyThemeResult', companyThemeResponse],
    status: [200, 400, 404],
  },
  'DELETE /api/company-themes/:id': {
    summary: 'Delete a company theme',
    status: [204, 400, 404],
  },
  'GET /api/share-links': { summary: 'List the share links (never the tokens)', status: [200] },
  'POST /api/share-links': {
    summary:
      'Create a share link for chosen items, optionally with a company theme and a tailored resume variant; the answer holds the token once',
    body: ['ShareLink', shareLinkInput],
    status: [201, 400, 404],
  },
  'POST /api/share-links/:id/revoke': {
    summary: 'Revoke a share link so it opens nothing',
    status: [200, 400, 404],
  },
  'POST /api/share-links/:id/restore': {
    summary: 'Undo a revoke made within the last minute; 409 after that',
    status: [200, 400, 404, 409],
  },
  // #343: the Level menu routes come with the central module (project-standards#1268).
  ...levelOperations,
};

const statusText: Record<number, string> = {
  200: 'Success',
  201: 'Created',
  204: 'Success, no content',
  400: 'Input validation failed or the ID is invalid',
  401: 'Sign-in required (no session from the shared sign-in)',
  404: 'No target',
  409: 'Duplicate or conflict',
  500: 'Server error',
  503: 'The shared sign-in service is unavailable or not configured',
};

export const document = buildOpenApi({
  title: 'Dev Career Portfolio API',
  description:
    'Dates are YYYY-MM-DD. Every error response is { error: English message }; a validation 400 also lists the invalid fields as fields: [{ path, message }].',
  errorDescription: 'English error message',
  // app.ts registers createErrorHandler({ fields: true }), so a validation 400 also lists the invalid fields (#200, #214).
  errorFields: true,
  operations,
  statusText,
});
