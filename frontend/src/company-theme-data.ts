import { type CSSProperties, useEffect } from 'react';

import { requestJson } from './lib/api';
import { listQuery } from './list-query';

// Company themes (#464 API, docs/decisions/0004-company-themes.md): design tokens taken from a company homepage. The
// editor is company-theme.tsx. Only colours, a font family name, one radius and a density exist here, never page content.

export const colourKeys = [
  'background',
  'foreground',
  'card',
  'cardForeground',
  'popover',
  'popoverForeground',
  'primary',
  'primaryForeground',
  'secondary',
  'secondaryForeground',
  'muted',
  'mutedForeground',
  'accent',
  'accentForeground',
  'border',
  'input',
  'ring',
] as const;
export type ColourKey = (typeof colourKeys)[number];
export type ColourSet = Record<ColourKey, string>;
export type Mode = 'light' | 'dark';

export const densities = ['tight', 'normal', 'loose'] as const;
type Density = (typeof densities)[number];
export const fontGenerics = ['sans', 'serif', 'mono'] as const;
type FontGeneric = (typeof fontGenerics)[number];

// The same list as `freeFonts` in backend/src/theme-tokens.ts; the server refuses any other name.
export const freeFonts = [
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Noto Sans',
  'Noto Sans KR',
  'Noto Serif',
  'Noto Serif KR',
  'Source Sans 3',
  'Source Serif 4',
  'Nunito',
  'Nunito Sans',
  'Work Sans',
  'DM Sans',
  'IBM Plex Sans',
  'IBM Plex Serif',
  'IBM Plex Mono',
  'Merriweather',
  'Playfair Display',
  'Lora',
  'Raleway',
  'Rubik',
  'Manrope',
  'Space Grotesk',
  'JetBrains Mono',
  'Fira Sans',
  'Fira Code',
  'Roboto Mono',
  'Roboto Slab',
  'Space Mono',
  'Gothic A1',
  'Nanum Gothic',
  'Nanum Myeongjo',
] as const;

export type ThemeTokens = {
  version: 1;
  light: ColourSet;
  dark: ColourSet;
  radius: number;
  density: Density;
  font: { name: string | null; generic: FontGeneric };
};

export type CompanyTheme = {
  id: number;
  applicationId: number | null;
  homepageUrl: string;
  tokens: ThemeTokens;
  extractedTokens: ThemeTokens | null;
  sourceNotes: string[];
  createdAt: string;
  updatedAt: string;
};

export type Adjustment = { mode: Mode; token: string; from: string; to: string };

export const colourLabels: Record<ColourKey, string> = {
  background: 'Background',
  foreground: 'Text',
  card: 'Card',
  cardForeground: 'Card text',
  popover: 'Popover',
  popoverForeground: 'Popover text',
  primary: 'Brand',
  primaryForeground: 'Text on brand',
  secondary: 'Secondary',
  secondaryForeground: 'Secondary text',
  muted: 'Muted',
  mutedForeground: 'Muted text',
  accent: 'Accent',
  accentForeground: 'Accent text',
  border: 'Border',
  input: 'Input border',
  ring: 'Focus ring',
};

// ---------------------------------------------------------------- contrast (the rule of the decision record)

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string) {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// [text or graphic token, token it sits on, minimum ratio]: the same pairs the server repairs on save.
const pairs: readonly [ColourKey, ColourKey, number][] = [
  ['primary', 'background', 3],
  ['foreground', 'background', 4.5],
  ['cardForeground', 'card', 4.5],
  ['popoverForeground', 'popover', 4.5],
  ['mutedForeground', 'background', 4.5],
  ['mutedForeground', 'muted', 4.5],
  ['primaryForeground', 'primary', 4.5],
  ['secondaryForeground', 'secondary', 4.5],
  ['accentForeground', 'accent', 4.5],
];

export type ContrastWarning = {
  foreground: ColourKey;
  background: ColourKey;
  ratio: number;
  min: number;
};

/** The pairs of one colour set that are below their minimum ratio. */
export function contrastWarnings(set: ColourSet): ContrastWarning[] {
  return pairs.flatMap(([foreground, background, min]) => {
    const ratio = contrastRatio(set[foreground], set[background]);
    return ratio < min ? [{ foreground, background, ratio: Math.round(ratio * 10) / 10, min }] : [];
  });
}

export const warningText = (warning: ContrastWarning) =>
  `${colourLabels[warning.foreground]} on ${colourLabels[warning.background].toLowerCase()} is ${String(warning.ratio)}:1 and needs ${String(warning.min)}:1`;

// ---------------------------------------------------------------- applying a theme

const densityScale: Record<Density, number> = { tight: 0.75, normal: 1, loose: 1.25 };
const genericStack: Record<FontGeneric, string> = {
  sans: 'Pretendard, -apple-system, BlinkMacSystemFont, system-ui, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
  serif: 'Pretendard, "Noto Serif KR", Georgia, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

const cssNames: Record<ColourKey, string> = {
  background: '--background',
  foreground: '--foreground',
  card: '--card',
  cardForeground: '--card-foreground',
  popover: '--popover',
  popoverForeground: '--popover-foreground',
  primary: '--primary',
  primaryForeground: '--primary-foreground',
  secondary: '--secondary',
  secondaryForeground: '--secondary-foreground',
  muted: '--muted',
  mutedForeground: '--muted-foreground',
  accent: '--accent',
  accentForeground: '--accent-foreground',
  border: '--border',
  input: '--input',
  ring: '--ring',
};

/**
 * The scoped CSS variables of a theme in one mode, for the `style` of one wrapper element. Only the tokens of the
 * decision record are set; status colours, touch target and motion keep the shared values.
 * Each colour is set twice: the utilities read `--foreground`, but the base styles (headings, borders, focus rings) read
 * `--color-foreground`, which is already computed at the root in the app's own mode (#536).
 */
export function themeStyle(tokens: ThemeTokens, mode: Mode): CSSProperties {
  const scale = densityScale[tokens.density];
  const font = tokens.font.name === null ? '' : `"${tokens.font.name}", `;
  const variables: Record<string, string> = {
    ...Object.fromEntries(
      colourKeys.flatMap((key) => [
        [cssNames[key], tokens[mode][key]],
        [cssNames[key].replace('--', '--color-'), tokens[mode][key]],
      ]),
    ),
    '--radius': `${String(tokens.radius)}px`,
    '--font-family-sans': `${font}${genericStack[tokens.font.generic]}`,
    '--page-x': `${String(scale)}rem`,
    '--section-gap': `${String(1.5 * scale)}rem`,
    '--stack-gap': `${String(0.75 * scale)}rem`,
    colorScheme: mode,
  };
  return variables;
}

/** The Google Fonts stylesheet of the theme's one family, or null for the default font. */
export function fontHref(tokens: ThemeTokens): string | null {
  const name = tokens.font.name;
  if (name === null) return null;
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replaceAll('%20', '+')}:wght@400;600;700&display=swap`;
}

/** Loads the theme's one Google Fonts family while the component is mounted. */
export function useThemeFont(tokens: ThemeTokens | null) {
  const href = tokens === null ? null : fontHref(tokens);
  useEffect(() => {
    if (href === null) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
    return () => link.remove();
  }, [href]);
}

/** A short name for a theme in a list: the host of its homepage. */
export function themeName(theme: Pick<CompanyTheme, 'homepageUrl'>) {
  try {
    return new URL(theme.homepageUrl).hostname.replace(/^www\./, '');
  } catch {
    return theme.homepageUrl;
  }
}

// ---------------------------------------------------------------- API

const base = '/api/company-themes';

export const companyThemeList = listQuery(
  base,
  (body: { companyThemes: CompanyTheme[] }) => body.companyThemes,
);

type Saved = { companyTheme: CompanyTheme; adjustments: Adjustment[] };
export type Extracted = {
  companyTheme: CompanyTheme | null;
  adjustments: Adjustment[];
  notes: string[];
};

export const companyThemeApi = {
  extract: (homepageUrl: string) =>
    requestJson<Extracted>(`${base}/extract`, { method: 'POST', body: { homepageUrl } }),
  update: (theme: CompanyTheme, tokens: ThemeTokens) =>
    requestJson<Saved>(`${base}/${String(theme.id)}`, {
      method: 'PUT',
      body: {
        homepageUrl: theme.homepageUrl,
        applicationId: theme.applicationId,
        tokens,
        sourceNotes: theme.sourceNotes,
      },
    }),
  remove: (id: number) => requestJson<undefined>(`${base}/${String(id)}`, { method: 'DELETE' }),
};
