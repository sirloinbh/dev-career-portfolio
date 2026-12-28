import type { BrandingLink } from './branding-data';
import type { ThemeTokens } from './company-theme-data';
import type { Education } from './education-data';
import { requestJson } from './lib/api';
import { apiKey, useApiQuery } from './lib/query';

// Share links (#236): API calls. The management screen is in share.tsx, the public page in share-page.tsx.

export const shareKinds = [
  'careers',
  'projects',
  'educations',
  'certifications',
  'brandingLinks',
] as const;
export type ShareKind = (typeof shareKinds)[number];

/** The heading of the public page. The link's name is private, so every shared page has this one (#517). */
export const sharedPageHeading = 'Shared portfolio';

export const shareKindTitles: Record<ShareKind, string> = {
  careers: 'Career',
  projects: 'Projects',
  educations: 'Education',
  certifications: 'Certifications',
  brandingLinks: 'Links',
};

export type ShareLink = {
  id: number;
  label: string;
  counts: Record<ShareKind, number>;
  /** The company theme and the tailored resume variant the link names (#466), or null. */
  companyThemeId: number | null;
  resumeVariantId: number | null;
  createdAt: string;
  revokedAt: string | null;
};

export type ShareInput = { label: string } & Partial<Record<ShareKind, number[]>> & {
    companyThemeId?: number | null;
    resumeVariantId?: number | null;
  };

/** What the public page shows: only fields the server chose to publish. */
export type SharedPortfolio = {
  careers: {
    id: number;
    company: string;
    department: string | null;
    position: string | null;
    startDate: string;
    endDate: string | null;
    duties: string | null;
    achievements: string | null;
  }[];
  projects: {
    id: number;
    name: string;
    organization: string | null;
    startDate: string;
    endDate: string | null;
    role: string | null;
    summary: string | null;
    contributions: string | null;
    repositoryUrl: string | null;
    serviceUrl: string | null;
    skills: string[];
  }[];
  educations: {
    id: number;
    school: string;
    major: string;
    degree: Education['degree'];
    status: Education['status'];
    startDate: string;
    endDate: string | null;
  }[];
  certifications: {
    id: number;
    name: string;
    issuer: string | null;
    acquiredDate: string;
    expiryDate: string | null;
  }[];
  /** Only the links the owner chose to share (#300). */
  brandingLinks: Pick<BrandingLink, 'id' | 'platform' | 'label' | 'url'>[];
  /** The theme's tokens, applied to this page only (#466). Null: the normal look. */
  companyTheme: { tokens: ThemeTokens } | null;
  /** The tailored resume text in Markdown (#466), never its coverage report. */
  resumeVariant: { id: number; body: string } | null;
};

export const shareLinksPath = '/api/share-links';
const sharePath = (token: string) => `/api/share/${encodeURIComponent(token)}`;
/** The page address a person sends; the token is the secret. */
export const shareUrl = (origin: string, token: string) =>
  `${origin}/share/${encodeURIComponent(token)}`;

export const shareApi = {
  create: (input: ShareInput) =>
    requestJson<{ shareLink: ShareLink; token: string }>(shareLinksPath, {
      method: 'POST',
      body: input,
    }),
  revoke: (id: number) =>
    requestJson<{ shareLink: ShareLink }>(`${shareLinksPath}/${String(id)}/revoke`, {
      method: 'POST',
    }),
  restore: (id: number) =>
    requestJson<{ shareLink: ShareLink }>(`${shareLinksPath}/${String(id)}/restore`, {
      method: 'POST',
    }),
  read: (token: string) => requestJson<SharedPortfolio>(sharePath(token)),
};

export function useShareLinks() {
  return useApiQuery<{ shareLinks: ShareLink[] }>(apiKey(shareLinksPath), shareLinksPath);
}
