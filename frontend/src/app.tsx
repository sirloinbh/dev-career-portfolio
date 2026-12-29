import { signInUrl } from '@sirloinbh/auth-client';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  Briefcase,
  CalendarCheck,
  FileText,
  FileUser,
  History,
  Link2,
  Milestone,
  Palette,
  Share2,
  UserRound,
} from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { BrowserRouter, generatePath, Navigate, Route, Routes, useLocation } from 'react-router';

import type { ApplicationPaths } from './application-data';
import { authOrigin } from './auth-origin';
import { BottomNav } from './bottom-nav';
import type { CareerPaths } from './career-data';
import type { CertificationPaths } from './certification-data';
import { AppShell, type NavItem } from './components/layout/app-shell';
import { Skeleton } from './components/ui/skeleton';
import { Toaster } from './components/ui/sonner';
import { type DashboardPaths } from './dashboard';
import type { EducationPaths } from './education-data';
import { FirstRunGuide } from './first-run-guide';
import type { Health } from './health';
import { EditHome, HomeScreen, PublicHomePage } from './home';
import { ROOT_DOMAIN } from './lib/auth-config';
import { DashboardIcon, HomeIcon, SettingsIcon } from './lib/icons';
import { createQueryClient } from './lib/query';
import {
  ApplicationList,
  ApplicationQuestions,
  BrandingScreen,
  CareerList,
  CertificationList,
  CompanyThemesScreen,
  DashboardScreen,
  EditApplication,
  EditCareer,
  EditCertification,
  EditEducation,
  EditProject,
  EditQuestions,
  EditSkill,
  EducationList,
  JobPostingImportScreen,
  LevelPage,
  NewApplication,
  NewCareer,
  NewCertification,
  NewEducation,
  NewProject,
  NewSkill,
  PostingList,
  preloadPages,
  ProfileLayout,
  ProjectList,
  ResumeScreen,
  SearchNotesScreen,
  SettingsScreen,
  SharedPortfolioPage,
  ShareScreen,
  SkillList,
  TailorResumeScreen,
  TailorReviewScreen,
  TailorScreen,
  TimelinePage,
} from './pages';
import { profileAreas } from './profile-areas';
import type { ProjectPaths } from './project-data';
import { searchContent } from './search-content';
import { AccountActions, SignInGate } from './sign-in';
import type { SkillPaths } from './skill-data';
import { type TimelinePaths } from './timeline';
import { TodayPage } from './today';
import type { TabItem } from './ui-local/tab-state';
import { useVisitor } from './visitor';

// Every page URL lives here (central docs/directory-rules.md).
const pages = {
  home: '/',
  editHome: '/home/edit',
  today: '/today',
  dashboard: '/dashboard',
  educations: '/educations',
  newEducation: '/educations/new',
  editEducation: '/educations/:id/edit',
  careers: '/careers',
  newCareer: '/careers/new',
  editCareer: '/careers/:id/edit',
  projects: '/projects',
  newProject: '/projects/new',
  editProject: '/projects/:id/edit',
  skills: '/skills',
  newSkill: '/skills/new',
  editSkill: '/skills/:id/edit',
  certifications: '/certifications',
  newCertification: '/certifications/new',
  editCertification: '/certifications/:id/edit',
  applications: '/applications',
  newApplication: '/applications/new',
  applicationQuestions: '/applications/:id',
  editQuestions: '/applications/:id/questions/edit',
  editApplication: '/applications/:id/edit',
  tailor: '/applications/:id/tailor',
  tailorResume: '/applications/:id/tailor/resume',
  tailorReview: '/applications/:id/tailor/review/:variantId',
  postings: '/postings',
  newPosting: '/postings/new',
  editPosting: '/postings/:id/edit',
  timeline: '/timeline',
  resume: '/resume',
  share: '/share',
  branding: '/branding',
  searchNotes: '/search-notes',
  companyThemes: '/company-themes',
  jobPostingImport: '/job-posting-import',
  sharedPage: '/share/:token',
  level: '/level',
  settings: '/settings',
} as const;

const educationPaths: EducationPaths = {
  list: pages.educations,
  create: pages.newEducation,
  edit: (id) => generatePath(pages.editEducation, { id: String(id) }),
};

const skillPaths: SkillPaths = {
  list: pages.skills,
  create: pages.newSkill,
  edit: (id) => generatePath(pages.editSkill, { id: String(id) }),
};

const projectPaths: ProjectPaths = {
  list: pages.projects,
  create: pages.newProject,
  edit: (id) => generatePath(pages.editProject, { id: String(id) }),
};

const certificationPaths: CertificationPaths = {
  list: pages.certifications,
  create: pages.newCertification,
  edit: (id) => generatePath(pages.editCertification, { id: String(id) }),
};

const applicationPaths: ApplicationPaths = {
  list: pages.applications,
  create: pages.newApplication,
  edit: (id) => generatePath(pages.editApplication, { id: String(id) }),
  questions: (id) => generatePath(pages.applicationQuestions, { id: String(id) }),
  editQuestions: (id) => generatePath(pages.editQuestions, { id: String(id) }),
  tailor: (id) => generatePath(pages.tailor, { id: String(id) }),
};

// A posting is an application in the Considering stage (#441): its screens are the application ones, with the
// postings list as the way back. The cover letter screens stay under /applications.
const postingPaths: ApplicationPaths = {
  ...applicationPaths,
  list: pages.postings,
  create: pages.newPosting,
  edit: (id) => generatePath(pages.editPosting, { id: String(id) }),
};

const dashboardPaths: DashboardPaths = {
  educations: pages.educations,
  careers: pages.careers,
  projects: pages.projects,
  skills: pages.skills,
  certifications: pages.certifications,
  applications: pages.applications,
  postings: pages.postings,
};

const careerPaths: CareerPaths = {
  list: pages.careers,
  create: pages.newCareer,
  edit: (id) => generatePath(pages.editCareer, { id: String(id) }),
  projectEdit: projectPaths.edit,
};

const timelinePaths: TimelinePaths = {
  career: careerPaths.edit,
  education: educationPaths.edit,
  project: projectPaths.edit,
};

// Main menu (LNB) items, in display order.
const nav: NavItem[] = [
  // #452: Home (introduction and resume) is the first menu, and Today the second.
  { to: pages.home, label: 'Home', icon: HomeIcon, activePaths: [pages.editHome] },
  { to: pages.today, label: 'Today', icon: CalendarCheck },
  // One item for the five profile tabs: it opens the first tab and is marked on all five areas (#293).
  {
    to: pages.educations,
    label: 'Profile',
    icon: UserRound,
    activePaths: profileAreas.map((area) => area.to),
  },
  { to: pages.timeline, label: 'Timeline', icon: History },
  { to: pages.postings, label: 'Postings', icon: Briefcase },
  { to: pages.applications, label: 'Cover letters', icon: FileText },
  { to: pages.resume, label: 'Resume', icon: FileUser },
  { to: pages.share, label: 'Share', icon: Share2 },
  { to: pages.branding, label: 'Branding', icon: Link2 },
  { to: pages.companyThemes, label: 'Themes', icon: Palette },
  { to: pages.dashboard, label: 'Dashboard', icon: DashboardIcon },
  { to: pages.level, label: 'Level', icon: Milestone },
  { to: pages.settings, label: 'Settings', icon: SettingsIcon },
];

// Phone bottom bar (#363): four menu items as tabs, the rest behind More. Both lists come from `nav`.
const tabPaths: string[] = [pages.home, pages.today, pages.educations, pages.applications];
const toTab = (item: NavItem): TabItem | null =>
  item.icon
    ? { to: item.to, label: item.label, icon: item.icon, activePaths: item.activePaths }
    : null;
// "Cover letters" wraps in a quarter of a phone's width, so its tab is shorter.
const tabLabels: Record<string, string> = { [pages.applications]: 'Letters' };
const bottomTabs = nav
  .filter((item) => tabPaths.includes(item.to))
  .flatMap((item) => toTab({ ...item, label: tabLabels[item.to] ?? item.label }) ?? []);
const moreTabs = nav
  .filter((item) => !tabPaths.includes(item.to))
  .flatMap((item) => toTab(item) ?? []);

function useHealth() {
  const [health, setHealth] = useState<Health>({ state: 'loading' });
  useEffect(() => {
    fetch('/api/health')
      .then(async (response) => {
        const data = (await response.json()) as { today?: string; error?: string };
        setHealth(
          response.ok && data.today
            ? { state: 'ok', today: data.today }
            : { state: 'error', message: data.error ?? 'Cannot check the server status' },
        );
      })
      .catch(() => setHealth({ state: 'error', message: 'Cannot reach the server' }));
  }, []);
  return health;
}

function AppRoutes() {
  return (
    // Router updates outside a React transition: inside one, a search box that shows the URL text is reset between keys,
    // which breaks Korean composition and drops letters (#534).
    <BrowserRouter useTransitions={false}>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading the page">
            <Skeleton className="h-40 w-full" />
          </div>
        }
      >
        <Routes>
          {/* #236: the public shared page sits outside the sign-in gate; everything else is behind it. */}
          <Route path={pages.sharedPage} element={<SharedPortfolioPage />} />
          <Route path="*" element={<AppEntry />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

/**
 * #452: `/` is public. A visitor without a session sees the Home page without the app shell; a signed-in owner gets the
 * app, where Home is the first menu. Every other address stays behind the sign-in gate. Without a sign-in origin (a
 * local run) there is no gate, so the app opens as before.
 */
function AppEntry() {
  const origin = authOrigin(window.location, ROOT_DOMAIN);
  return origin ? <SignedAppEntry origin={origin} /> : <PrivateApp />;
}

function SignedAppEntry({ origin }: { origin: string }) {
  const { pathname } = useLocation();
  const visitor = useVisitor();
  if (pathname === pages.home && visitor.status !== 'signed-in') {
    if (visitor.status === 'loading')
      return (
        <div role="status" aria-label="Loading the page">
          <Skeleton className="h-40 w-full" />
        </div>
      );
    // Signed out, or the sign-in check failed: the public page still works without it.
    return <PublicHomePage signInHref={signInUrl(origin, window.location.href)} />;
  }
  return <PrivateApp />;
}

function PrivateApp() {
  const health = useHealth();
  // Fetch the other pages' chunks once the first screen has settled.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 2000));
    idle(() => void preloadPages());
  }, []);
  return (
    <>
      <SignInGate>
        <FirstRunGuide>
          <AppShell
            appName="Dev Career Portfolio"
            nav={nav}
            actions={<AccountActions />}
            searchContent={searchContent}
          >
            <Suspense
              fallback={
                <div role="status" aria-label="Loading the page">
                  <Skeleton className="h-40 w-full" />
                </div>
              }
            >
              <Routes>
                <Route path={pages.home} element={<HomeScreen editPath={pages.editHome} />} />
                <Route path={pages.editHome} element={<EditHome homePath={pages.home} />} />
                <Route path={pages.today} element={<TodayPage paths={applicationPaths} />} />
                <Route
                  path={pages.dashboard}
                  element={<DashboardScreen paths={dashboardPaths} health={health} />}
                />
                <Route path={pages.timeline} element={<TimelinePage paths={timelinePaths} />} />
                <Route element={<ProfileLayout />}>
                  <Route
                    path={pages.educations}
                    element={<EducationList paths={educationPaths} />}
                  />
                  <Route
                    path={pages.newEducation}
                    element={<NewEducation paths={educationPaths} />}
                  />
                  <Route
                    path={pages.editEducation}
                    element={<EditEducation paths={educationPaths} />}
                  />
                  <Route path={pages.careers} element={<CareerList paths={careerPaths} />} />
                  <Route path={pages.newCareer} element={<NewCareer paths={careerPaths} />} />
                  <Route path={pages.editCareer} element={<EditCareer paths={careerPaths} />} />
                  <Route path={pages.projects} element={<ProjectList paths={projectPaths} />} />
                  <Route path={pages.newProject} element={<NewProject paths={projectPaths} />} />
                  <Route path={pages.editProject} element={<EditProject paths={projectPaths} />} />
                  <Route path={pages.skills} element={<SkillList paths={skillPaths} />} />
                  <Route path={pages.newSkill} element={<NewSkill paths={skillPaths} />} />
                  <Route path={pages.editSkill} element={<EditSkill paths={skillPaths} />} />
                  <Route
                    path={pages.certifications}
                    element={<CertificationList paths={certificationPaths} />}
                  />
                  <Route
                    path={pages.newCertification}
                    element={<NewCertification paths={certificationPaths} />}
                  />
                  <Route
                    path={pages.editCertification}
                    element={<EditCertification paths={certificationPaths} />}
                  />
                </Route>
                <Route
                  path={pages.applications}
                  element={<ApplicationList paths={applicationPaths} />}
                />
                <Route
                  path={pages.postings}
                  element={
                    <PostingList
                      paths={postingPaths}
                      links={{ importTo: pages.jobPostingImport, notesTo: pages.searchNotes }}
                    />
                  }
                />
                <Route
                  path={pages.newPosting}
                  element={<NewApplication paths={postingPaths} posting />}
                />
                <Route
                  path={pages.editPosting}
                  element={<EditApplication paths={postingPaths} posting />}
                />
                <Route
                  path={pages.newApplication}
                  element={<NewApplication paths={applicationPaths} />}
                />
                <Route
                  path={pages.editApplication}
                  element={<EditApplication paths={applicationPaths} />}
                />
                <Route
                  path={pages.applicationQuestions}
                  element={<ApplicationQuestions paths={applicationPaths} />}
                />
                <Route
                  path={pages.editQuestions}
                  element={<EditQuestions paths={applicationPaths} />}
                />
                <Route path={pages.tailor} element={<TailorScreen />} />
                <Route path={pages.tailorResume} element={<TailorResumeScreen />} />
                <Route path={pages.tailorReview} element={<TailorReviewScreen />} />
                <Route path={pages.resume} element={<ResumeScreen />} />
                <Route path={pages.share} element={<ShareScreen />} />
                <Route path={pages.branding} element={<BrandingScreen />} />
                <Route path={pages.searchNotes} element={<SearchNotesScreen />} />
                <Route path={pages.companyThemes} element={<CompanyThemesScreen />} />
                <Route path={pages.jobPostingImport} element={<JobPostingImportScreen />} />
                <Route path={pages.level} element={<LevelPage goal="Developer career" />} />
                <Route path={pages.settings} element={<SettingsScreen health={health} />} />
                <Route path="*" element={<Navigate to={pages.home} replace />} />
              </Routes>
            </Suspense>
            <BottomNav tabs={bottomTabs} more={moreTabs} />
          </AppShell>
          <Toaster />
        </FirstRunGuide>
      </SignInGate>
    </>
  );
}

export function App() {
  // One client for the whole app, kept in state so a re-render does not make a new one (shared settings, #152).
  const [queryClient] = useState(() => createQueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <AppRoutes />
    </QueryClientProvider>
  );
}
