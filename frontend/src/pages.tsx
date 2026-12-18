import { lazyPage } from './lib/lazy-page';

// #357: each page is its own chunk; the start page stays in the entry bundle. The app preloads the rest when the browser is idle.
export const ApplicationList = lazyPage(() =>
  import('./applications').then((m) => m.ApplicationList),
);
export const EditApplication = lazyPage(() =>
  import('./applications').then((m) => m.EditApplication),
);
export const NewApplication = lazyPage(() =>
  import('./applications').then((m) => m.NewApplication),
);
export const TailorReviewScreen = lazyPage(() =>
  import('./tailor-review').then((m) => m.TailorReviewScreen),
);
export const TailorResumeScreen = lazyPage(() =>
  import('./tailor-resume').then((m) => m.TailorResumeScreen),
);
export const TailorScreen = lazyPage(() => import('./tailor').then((m) => m.TailorScreen));
export const PostingList = lazyPage(() => import('./postings').then((m) => m.PostingList));
export const SearchNotesScreen = lazyPage(() =>
  import('./search-note').then((m) => m.SearchNotesScreen),
);
export const CompanyThemesScreen = lazyPage(() =>
  import('./company-theme').then((m) => m.CompanyThemesScreen),
);
export const JobPostingImportScreen = lazyPage(() =>
  import('./job-posting-import').then((m) => m.JobPostingImportScreen),
);
export const BrandingScreen = lazyPage(() => import('./branding').then((m) => m.BrandingScreen));
export const CareerList = lazyPage(() => import('./careers').then((m) => m.CareerList));
export const EditCareer = lazyPage(() => import('./careers').then((m) => m.EditCareer));
export const NewCareer = lazyPage(() => import('./careers').then((m) => m.NewCareer));
export const CertificationList = lazyPage(() =>
  import('./certifications').then((m) => m.CertificationList),
);
export const EditCertification = lazyPage(() =>
  import('./certifications').then((m) => m.EditCertification),
);
export const NewCertification = lazyPage(() =>
  import('./certifications').then((m) => m.NewCertification),
);
export const EditQuestions = lazyPage(() =>
  import('./cover-letter-form').then((m) => m.EditQuestions),
);
export const ApplicationQuestions = lazyPage(() =>
  import('./cover-letter-questions').then((m) => m.ApplicationQuestions),
);
export const DashboardScreen = lazyPage(() => import('./dashboard').then((m) => m.DashboardScreen));
export const EditEducation = lazyPage(() => import('./educations').then((m) => m.EditEducation));
export const EducationList = lazyPage(() => import('./educations').then((m) => m.EducationList));
export const NewEducation = lazyPage(() => import('./educations').then((m) => m.NewEducation));
export const LevelPage = lazyPage(() => import('./level/level-page').then((m) => m.LevelPage));
export const ProfileLayout = lazyPage(() => import('./profile-tabs').then((m) => m.ProfileLayout));
export const EditProject = lazyPage(() => import('./projects').then((m) => m.EditProject));
export const NewProject = lazyPage(() => import('./projects').then((m) => m.NewProject));
export const ProjectList = lazyPage(() => import('./projects').then((m) => m.ProjectList));
export const ResumeScreen = lazyPage(() => import('./resume').then((m) => m.ResumeScreen));
export const SettingsScreen = lazyPage(() => import('./settings').then((m) => m.SettingsScreen));
export const ShareScreen = lazyPage(() => import('./share').then((m) => m.ShareScreen));
export const SharedPortfolioPage = lazyPage(() =>
  import('./share-page').then((m) => m.SharedPortfolioPage),
);
export const EditSkill = lazyPage(() => import('./skills').then((m) => m.EditSkill));
export const NewSkill = lazyPage(() => import('./skills').then((m) => m.NewSkill));
export const SkillList = lazyPage(() => import('./skills').then((m) => m.SkillList));
export const TimelinePage = lazyPage(() => import('./timeline').then((m) => m.TimelinePage));

const all = [
  ApplicationList,
  EditApplication,
  NewApplication,
  PostingList,
  BrandingScreen,
  CareerList,
  EditCareer,
  NewCareer,
  CertificationList,
  EditCertification,
  NewCertification,
  EditQuestions,
  ApplicationQuestions,
  DashboardScreen,
  EditEducation,
  EducationList,
  NewEducation,
  LevelPage,
  ProfileLayout,
  EditProject,
  NewProject,
  ProjectList,
  ResumeScreen,
  JobPostingImportScreen,
  CompanyThemesScreen,
  SearchNotesScreen,
  SettingsScreen,
  ShareScreen,
  TailorResumeScreen,
  TailorReviewScreen,
  TailorScreen,
  SharedPortfolioPage,
  EditSkill,
  NewSkill,
  SkillList,
  TimelinePage,
];

/** Loads every page chunk; a failure is ignored here because the page itself retries when it is opened. */
export const preloadPages = () => Promise.allSettled(all.map((page) => page.preload()));
