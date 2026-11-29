import type { LucideIcon } from 'lucide-react';
import { AtSign, Briefcase, Camera, Code, Globe, Rss, Video } from 'lucide-react';

import { requestJson } from './lib/api';
import { listQuery } from './list-query';

// Branding links (#298 API, #299 page): the owner's SNS and web links. The page is in branding.tsx.

export const brandingPlatforms = [
  'linkedin',
  'github',
  'youtube',
  'blog',
  'x',
  'instagram',
  'other',
] as const;
export type BrandingPlatform = (typeof brandingPlatforms)[number];

export const platformNames: Record<BrandingPlatform, string> = {
  linkedin: 'LinkedIn',
  github: 'GitHub',
  youtube: 'YouTube',
  blog: 'Blog',
  x: 'X',
  instagram: 'Instagram',
  other: 'Other',
};

// The icon set has no brand logos, so each platform gets a plain symbol; the platform name is always written next to it.
export const platformIcons: Record<BrandingPlatform, LucideIcon> = {
  linkedin: Briefcase,
  github: Code,
  youtube: Video,
  blog: Rss,
  x: AtSign,
  instagram: Camera,
  other: Globe,
};

export type BrandingLink = {
  id: number;
  platform: BrandingPlatform;
  label: string;
  url: string;
  sortOrder: number;
};

export type BrandingLinkInput = Pick<BrandingLink, 'platform' | 'label' | 'url'> & {
  sortOrder?: number;
};

const base = '/api/branding-links';

export const brandingList = listQuery(
  base,
  (body: { brandingLinks: BrandingLink[] }) => body.brandingLinks,
);

export const brandingApi = {
  create: (input: BrandingLinkInput) =>
    requestJson<{ brandingLink: BrandingLink }>(base, { method: 'POST', body: input }),
  update: (id: number, input: BrandingLinkInput) =>
    requestJson<{ brandingLink: BrandingLink }>(`${base}/${id}`, { method: 'PUT', body: input }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
};

/** The input that moves the link at `index` one place (`by` -1 up, +1 down); only links whose position changes are sent. */
export function reorderCalls(links: readonly BrandingLink[], index: number, by: -1 | 1) {
  const target = index + by;
  if (target < 0 || target >= links.length) return [];
  const order = [...links];
  const [moved] = order.splice(index, 1);
  if (!moved) return [];
  order.splice(target, 0, moved);
  return order.flatMap((link, position) =>
    link.sortOrder === position
      ? []
      : [
          {
            id: link.id,
            input: {
              platform: link.platform,
              label: link.label,
              url: link.url,
              sortOrder: position,
            },
          },
        ],
  );
}
