import type { Express } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { defineEntity, registerEntityRoutes } from '../entity.js';
import { objectBodyError, oneOfError, optionalLink, requiredText } from './shared.js';

const brandingPlatforms = [
  'linkedin',
  'github',
  'youtube',
  'blog',
  'x',
  'instagram',
  'other',
] as const;

export const brandingLinkInput = z.object(
  {
    platform: z.enum(brandingPlatforms, { error: oneOfError('Platform', brandingPlatforms) }),
    label: requiredText('Label', 60),
    // optionalLink checks http(s) and spaces; a link here is required, so a blank value is refused too.
    url: optionalLink('Link').refine((value) => value !== null, { error: 'Link is required' }),
    // Missing: a new link goes last, and an edit keeps its place.
    sortOrder: z
      .number({ error: 'Order must be a whole number' })
      .int({ error: 'Order must be a whole number' })
      .min(0, 'Order must be 0 or more')
      .max(100000, 'Order must be at most 100000')
      .optional(),
  },
  objectBodyError,
);

const brandingLink = defineEntity<z.output<typeof brandingLinkInput>>({
  table: 'branding_links',
  label: 'Branding link',
  fields: {
    platform: 'platform',
    label: 'label',
    url: 'url',
    // A missing order (pg sends undefined as NULL) puts a new link last and leaves an edited link where it is.
    sortOrder: {
      column: 'sort_order',
      insert: 'COALESCE(?, (SELECT COALESCE(MAX(sort_order) + 1, 0) FROM branding_links))',
      update: 'COALESCE(?, sort_order)',
    },
  },
});

export function registerBrandingLinkRoutes(app: Express, pool: Pool) {
  registerEntityRoutes(app, pool, {
    entity: brandingLink,
    input: brandingLinkInput,
    singular: 'branding link',
    plural: 'branding-links',
    key: 'brandingLink',
    listKey: 'brandingLinks',
    order: 'sort_order, id',
    readOne: false,
  });
}
