// The addresses of the Profile area (#293): five tabs under /profile.

/** The addresses of the Profile area. The old top-level addresses (`/careers/...`) redirect here. */
export const profilePages = {
  profile: '/profile',
  educations: '/profile/educations',
  newEducation: '/profile/educations/new',
  editEducation: '/profile/educations/:id/edit',
  careers: '/profile/careers',
  newCareer: '/profile/careers/new',
  editCareer: '/profile/careers/:id/edit',
  projects: '/profile/projects',
  newProject: '/profile/projects/new',
  editProject: '/profile/projects/:id/edit',
  skills: '/profile/skills',
  newSkill: '/profile/skills/new',
  editSkill: '/profile/skills/:id/edit',
  certifications: '/profile/certifications',
  newCertification: '/profile/certifications/new',
  editCertification: '/profile/certifications/:id/edit',
} as const;

/** The old address of each page and the new one it moves to. */
export const legacyRedirects = [
  ['/educations', profilePages.educations],
  ['/educations/new', profilePages.newEducation],
  ['/educations/:id/edit', profilePages.editEducation],
  ['/careers', profilePages.careers],
  ['/careers/new', profilePages.newCareer],
  ['/careers/:id/edit', profilePages.editCareer],
  ['/projects', profilePages.projects],
  ['/projects/new', profilePages.newProject],
  ['/projects/:id/edit', profilePages.editProject],
  ['/skills', profilePages.skills],
  ['/skills/new', profilePages.newSkill],
  ['/skills/:id/edit', profilePages.editSkill],
  ['/certifications', profilePages.certifications],
  ['/certifications/new', profilePages.newCertification],
  ['/certifications/:id/edit', profilePages.editCertification],
] as const;
