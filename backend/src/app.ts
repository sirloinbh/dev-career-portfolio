import { meHandler } from '@sirloinbh/auth-client';
import express from 'express';
import type { Pool } from 'pg';
import { types } from 'pg';

import { tools } from './ai-tools.js';
import type { CertManagerClient } from './cert-manager-client.js';
import { type AiService, registerAiDraftRoutes } from './routes/ai-draft.js';
import { registerApplicationFormRoutes } from './routes/application-forms.js';
import { registerApplicationProjectRoutes } from './routes/application-projects.js';
import { registerApplicationRoutes } from './routes/applications.js';
import { registerAttachmentRoutes } from './routes/attachments.js';
import { registerBrandingLinkRoutes } from './routes/branding-links.js';
import { registerCareerRoutes } from './routes/careers.js';
import { registerCertificationRoutes } from './routes/certifications.js';
import { registerCompanyThemeRoutes } from './routes/company-themes.js';
import { registerCoverLetterQuestionRoutes } from './routes/cover-letter-questions.js';
import { registerDashboardRoutes } from './routes/dashboard.js';
import { importPath, registerDataTransferRoutes } from './routes/data.js';
import { registerEducationRoutes } from './routes/educations.js';
import { registerHomeRoutes, registerPublicHomeRoutes } from './routes/home.js';
import { registerInterviewRoutes } from './routes/interviews.js';
import { registerJobPostingImportRoutes } from './routes/job-posting-import.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerResumeDraftRoutes } from './routes/resume-drafts.js';
import { registerSearchRoutes } from './routes/search.js';
import { registerSearchNoteRoutes } from './routes/search-notes.js';
import { registerPublicShareRoutes, registerShareLinkRoutes } from './routes/share.js';
import { registerSkillRoutes } from './routes/skills.js';
import { registerTailorRoutes } from './routes/tailor.js';
import { registerTailorVariantRoutes } from './routes/tailor-variants.js';
import { registerWebPageRoutes } from './routes/web-page.js';
import { setInt8Parser } from './standard/db.js';
import { appCommit } from './standard/health.js';
import { createErrorHandler, createRequestLog, notFound, serviceDate } from './standard/http.js';
import { registerLevelRoutes } from './standard/level.js';
import { apiRateLimit } from './standard/rate-limit.js';
import { registerToolRoutes } from './standard/tools.js';
import { settingsHandlers } from './standard/user-settings.js';
import { type Access, scopedPool, toolsAsCaller, userScope } from './user-scope.js';
import type { WebPageDeps } from './web-page.js';

// DATE columns stay YYYY-MM-DD strings so the service time zone never shifts them.
types.setTypeParser(1082, (value) => value);
// BIGINT ids come back as numbers, and a value above 2^53 throws instead of rounding (ADR-0025).
setInt8Parser(types);

export function createApp(
  basePool: Pool,
  options: {
    today?: () => string;
    /** The time of day in Asia/Seoul as HH:MM; tests pin it (#443). */
    time?: () => string;
    requestsPerMinute?: number | undefined;
    auth?: express.RequestHandler | undefined;
    /** Who may use the API while the database does not keep users apart (#353); see user-scope.ts. Unset: everyone. */
    access?: Access | undefined;
    toolsPublicKey?: string | undefined;
    /** Where the Cert Manager import reads from (#297); tests pass a stub. */
    certManager?: CertManagerClient | undefined;
    aiService?: AiService | undefined;
    /** How the web page reader reaches other sites (#458); tests pass a fake. */
    webPage?: { deps?: WebPageDeps | undefined; readsPerMinute?: number | undefined } | undefined;
  } = {},
) {
  // With the sign-in on, every request's queries run as the signed-in user (#353). The public routes (they run before
  // the sign-in) and a local run without sign-in use the plain pool.
  const pool = options.auth ? scopedPool(basePool) : basePool;
  const today = options.today ?? (() => serviceDate());
  const app = express();
  app.disable('x-powered-by');
  // project-standards#552: a request ID and one JSON log line for every request, a refused one included.
  // A share link's token is a secret: the log line says [token] instead (the same path is in the registry for nginx).
  app.use(createRequestLog({ mask: ['/api/share/:token'] }));
  // Before the body parser and every route, so a refused request costs neither parsing nor a query.
  apiRateLimit(
    app,
    options.requestsPerMinute === undefined ? {} : { limitPerMinute: options.requestsPerMinute },
  );
  const smallJson = express.json({ limit: '256kb' });
  // The data import accepts a whole export, so it has its own larger limit (#222).
  app.use((req, res, next) => (req.path === importPath ? next() : smallJson(req, res, next)));
  // #236: the public read-only routes, registered before the sign-in guard on purpose.
  registerPublicShareRoutes(app, pool);
  // #452: the Home page is public too (docs/decisions/0002-public-home-page.md); saving it stays behind the guard.
  registerPublicHomeRoutes(app, pool, options.access?.ownerUserId);
  // #106: the shared sign-in guards every /api route except /api/health, before any route registers.
  if (options.auth) {
    app.use('/api', options.auth);
    app.use('/api', userScope(options.access));
  }
  app.get('/api/me', meHandler);
  // #1327, #493: per-user time zone, weight unit and currency; `saved: false` tells the first-run guide to show.
  const settings = settingsHandlers(pool);
  app.get('/api/settings', settings.get);
  app.put('/api/settings', settings.put);
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
    } catch {
      // #138: a database outage is a 503 the probe can read, not the generic 500.
      res.status(503).json({ ok: false });
      return;
    }
    res.json({ ok: true, service: 'dev-career-portfolio', today: today(), commit: appCommit() });
  });
  registerEducationRoutes(app, pool);
  registerCareerRoutes(app, pool);
  registerProjectRoutes(app, pool);
  registerSkillRoutes(app, pool);
  registerSearchRoutes(app, pool);
  registerCertificationRoutes(app, pool, options.certManager);
  registerApplicationRoutes(app, pool, today);
  registerJobPostingImportRoutes(app, pool);
  registerCoverLetterQuestionRoutes(app, pool);
  registerInterviewRoutes(app, pool);
  registerApplicationProjectRoutes(app, pool);
  registerAttachmentRoutes(app, pool);
  registerApplicationFormRoutes(app, pool);
  registerResumeDraftRoutes(app, pool);
  registerAiDraftRoutes(app, options.aiService);
  registerWebPageRoutes(app, options.webPage);
  registerTailorVariantRoutes(app, pool);
  registerTailorRoutes(app, pool, { aiService: options.aiService, webPage: options.webPage?.deps });
  registerShareLinkRoutes(app, pool);
  registerBrandingLinkRoutes(app, pool);
  registerHomeRoutes(app, pool);
  registerSearchNoteRoutes(app, pool);
  registerCompanyThemeRoutes(app, pool, options.webPage);
  registerDashboardRoutes(app, pool, today, options.time);
  registerDataTransferRoutes(app, pool);
  // #343: the Level menu (central module, project-standards#1268).
  registerLevelRoutes(app, pool);
  // #711: shared-ai calls the AI tools here with a signed token. Outside /api, so the proxy never reaches it.
  registerToolRoutes(app, {
    app: 'dev-career-portfolio',
    tools: options.auth ? toolsAsCaller(tools, options.access) : tools,
    pool,
    publicKey: options.toolsPublicKey,
    requireBinding: true,
  });
  app.use('/api', notFound);
  app.use(createErrorHandler({ fields: true }));
  return app;
}
