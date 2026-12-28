// Company themes (#464, decision record docs/decisions/0004-company-themes.md): pure functions that turn the HTML and
// CSS text of a homepage into design tokens, repair contrast to WCAG AA, and check a theme. No network, no database.
// Only colours, a font family name, one radius and a density are ever taken. Never text, images, logos or layout.
import { z } from 'zod/v4';

import { closedPart, markedSpans, tagBlocks, withoutSpans } from './linear-scan.js';

const colourKeys = [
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
type ColourKey = (typeof colourKeys)[number];
type ColourSet = Record<ColourKey, string>;
type Mode = 'light' | 'dark';

const densities = ['tight', 'normal', 'loose'] as const;
const fontGenerics = ['sans', 'serif', 'mono'] as const;

// Freely licensed families (Google Fonts). A font name outside this list is never stored.
const freeFonts = [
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

// Well-known paid or system families and the free family that looks closest.
const closestFreeFont: Record<string, (typeof freeFonts)[number]> = {
  'helvetica neue': 'Inter',
  helvetica: 'Inter',
  arial: 'Inter',
  'sf pro': 'Inter',
  'sf pro text': 'Inter',
  'sf pro display': 'Inter',
  'proxima nova': 'Montserrat',
  gotham: 'Montserrat',
  circular: 'DM Sans',
  avenir: 'Nunito Sans',
  'avenir next': 'Nunito Sans',
  futura: 'Poppins',
  'segoe ui': 'Noto Sans',
  'malgun gothic': 'Noto Sans KR',
  nanumsquare: 'Nanum Gothic',
  georgia: 'Lora',
  'times new roman': 'Noto Serif',
  times: 'Noto Serif',
  garamond: 'Source Serif 4',
  menlo: 'JetBrains Mono',
  consolas: 'JetBrains Mono',
  'courier new': 'Space Mono',
};

const defaultRadius = 10;
const maxRadius = 24;

const hexColour = z
  .string({ error: 'Colour must be a hex value like #1a2b3c' })
  .regex(/^#[0-9a-fA-F]{6}$/, 'Colour must be a hex value like #1a2b3c');

const colourSetSchema = z.object(
  Object.fromEntries(colourKeys.map((key) => [key, hexColour])) as Record<
    ColourKey,
    typeof hexColour
  >,
  { error: 'Colours must be an object' },
);

export const themeTokensSchema = z.object(
  {
    version: z.literal(1, { error: 'Theme version must be 1' }),
    light: colourSetSchema,
    dark: colourSetSchema,
    radius: z
      .int({ error: 'Radius must be a whole number of pixels' })
      .min(0, 'Radius must be 0 to 24 pixels')
      .max(maxRadius, 'Radius must be 0 to 24 pixels'),
    density: z.enum(densities, { error: 'Density must be tight, normal or loose' }),
    font: z.object(
      {
        name: z
          .enum(freeFonts, { error: 'Font must be one of the supported free fonts' })
          .nullable(),
        generic: z.enum(fontGenerics, { error: 'Font kind must be sans, serif or mono' }),
      },
      { error: 'Font must be an object' },
    ),
  },
  { error: 'Theme tokens must be an object' },
);
export type ThemeTokens = z.output<typeof themeTokensSchema>;

// ---------------------------------------------------------------- colour maths

type Rgb = [number, number, number]; // sRGB, each 0..1

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex([r, g, b]: Rgb): string {
  const part = (c: number) =>
    Math.round(clamp01(c) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

type Oklch = { l: number; c: number; h: number };

function toOklch(hex: string): Oklch {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lab = {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
  return { l: lab.l, c: Math.hypot(lab.a, lab.b), h: Math.atan2(lab.b, lab.a) };
}

function oklchToLinear({ l, c, h }: Oklch): Rgb {
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
}

/** An OKLCH colour as hex; chroma is reduced until the colour fits the sRGB range. */
function fromOklch(colour: Oklch): string {
  let chroma = colour.c;
  for (let i = 0; i < 40; i += 1) {
    const linear = oklchToLinear({ ...colour, c: chroma });
    if (linear.every((c) => c >= -0.0005 && c <= 1.0005)) {
      return rgbToHex(linear.map(fromLinear) as Rgb);
    }
    chroma *= 0.9;
  }
  return rgbToHex(oklchToLinear({ ...colour, c: 0 }).map(fromLinear) as Rgb);
}

const withLightness = (hex: string, l: number) =>
  fromOklch({ ...toOklch(hex), l: Math.min(1, Math.max(0, l)) });

/** `t` of the way from `from` to `to`, mixed in sRGB. */
function mix(from: string, to: string, t: number): string {
  const [a, b] = [hexToRgb(from), hexToRgb(to)];
  return rgbToHex(a.map((value, i) => value + ((b[i] ?? 0) - value) * t) as Rgb);
}

// ---------------------------------------------------------------- contrast repair

const minText = 4.5;
const minGraphic = 3;

// [text or graphic token, token it sits on, minimum ratio]. The first token is the one that gets repaired.
const pairs: readonly [ColourKey, ColourKey, number][] = [
  ['primary', 'background', minGraphic],
  ['foreground', 'background', minText],
  ['cardForeground', 'card', minText],
  ['popoverForeground', 'popover', minText],
  ['mutedForeground', 'background', minText],
  ['mutedForeground', 'muted', minText],
  ['primaryForeground', 'primary', minText],
  ['secondaryForeground', 'secondary', minText],
  ['accentForeground', 'accent', minText],
];

export type Adjustment = { mode: Mode; token: ColourKey; from: string; to: string };

/** Moves `colour` in OKLCH lightness, away from its backgrounds, in steps of 0.01 until every ratio is met. */
function repairColour(colour: string, backgrounds: string[], min: number): string {
  const worst = (c: string) => Math.min(...backgrounds.map((bg) => contrastRatio(c, bg)));
  if (worst(colour) >= min) return colour;
  // The side (darker or lighter) whose extreme gives the better contrast always reaches 4.5 (black on any
  // background with luminance above 0.18, white on any below), so the loop ends.
  const darker = worst('#000000') >= worst('#ffffff');
  const start = toOklch(colour).l;
  for (let step = 1; step <= 100; step += 1) {
    const l = darker ? start - step * 0.01 : start + step * 0.01;
    const candidate = withLightness(colour, l);
    if (worst(candidate) >= min) return candidate;
    if (l <= 0 || l >= 1) break;
  }
  return darker ? '#000000' : '#ffffff';
}

/** Repairs every text and background pair of one colour set; returns the new set and what was changed. */
function repairColourSet(
  set: ColourSet,
  mode: Mode,
): { set: ColourSet; adjustments: Adjustment[] } {
  const next = { ...set };
  const original = { ...set };
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const [token, , min] of pairs) {
      const backgrounds = pairs
        .filter(([t, , m]) => t === token && m === min)
        .map(([, bg]) => next[bg]);
      const repaired = repairColour(next[token], backgrounds, min);
      if (repaired !== next[token]) {
        next[token] = repaired;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const adjustments = colourKeys
    .filter((key) => next[key] !== original[key])
    .map((token) => ({ mode, token, from: original[token], to: next[token] }));
  return { set: next, adjustments };
}

export type ContrastFailure = {
  mode: Mode;
  foreground: ColourKey;
  background: ColourKey;
  ratio: number;
  min: number;
};

/** Every pair of a theme that is below its minimum ratio. Empty when the theme meets WCAG AA. */
export function contrastFailures(tokens: Pick<ThemeTokens, 'light' | 'dark'>): ContrastFailure[] {
  const failures: ContrastFailure[] = [];
  for (const mode of ['light', 'dark'] as const) {
    for (const [foreground, background, min] of pairs) {
      const ratio = contrastRatio(tokens[mode][foreground], tokens[mode][background]);
      if (ratio < min)
        failures.push({ mode, foreground, background, ratio: Math.round(ratio * 100) / 100, min });
    }
  }
  return failures;
}

/** Repairs both colour sets of a theme (for example after a hand edit). */
export function repairTheme(tokens: ThemeTokens): {
  tokens: ThemeTokens;
  adjustments: Adjustment[];
} {
  const light = repairColourSet(tokens.light, 'light');
  const dark = repairColourSet(tokens.dark, 'dark');
  return {
    tokens: { ...tokens, light: light.set, dark: dark.set },
    adjustments: [...light.adjustments, ...dark.adjustments],
  };
}

// ---------------------------------------------------------------- building a theme

/** The 17 colours of one mode from three inputs; the rest is computed from them. Not yet repaired. */
function colourSetFrom(background: string, foreground: string, brand: string): ColourSet {
  const muted = mix(background, foreground, 0.06);
  const accent = mix(background, brand, 0.12);
  const primaryForeground =
    contrastRatio('#ffffff', brand) >= contrastRatio('#000000', brand) ? '#ffffff' : '#000000';
  return {
    background,
    foreground,
    card: background,
    cardForeground: foreground,
    popover: background,
    popoverForeground: foreground,
    primary: brand,
    primaryForeground,
    secondary: muted,
    secondaryForeground: foreground,
    muted,
    mutedForeground: mix(foreground, background, 0.35),
    accent,
    accentForeground: foreground,
    border: mix(background, foreground, 0.15),
    input: mix(background, foreground, 0.15),
    ring: brand,
  };
}

export type ThemeInput = {
  background: string;
  foreground: string;
  brand: string;
  radius: number;
  density: (typeof densities)[number];
  font: ThemeTokens['font'];
};

/**
 * A theme from the colours of a site that shows one mode. The other mode is derived by turning the background
 * and the text colour over in lightness. Both sets are then repaired to WCAG AA.
 */
export function buildTheme(input: ThemeInput): { tokens: ThemeTokens; adjustments: Adjustment[] } {
  const sourceIsDark = luminance(input.background) < 0.18;
  const turn = (hex: string, l: number) => withLightness(hex, l);
  const own = colourSetFrom(input.background, input.foreground, input.brand);
  const other = sourceIsDark
    ? colourSetFrom(turn(input.background, 0.985), turn(input.foreground, 0.2), input.brand)
    : colourSetFrom(turn(input.background, 0.16), turn(input.foreground, 0.96), input.brand);
  const base: ThemeTokens = {
    version: 1,
    light: sourceIsDark ? other : own,
    dark: sourceIsDark ? own : other,
    radius: input.radius,
    density: input.density,
    font: input.font,
  };
  return repairTheme(base);
}

// ---------------------------------------------------------------- reading a page

/** `themeColor` is the page's theme-color meta value when the HTML itself is not at hand. */
export type PageSource = { html: string; css: string[]; themeColor?: string | undefined };
export type Extraction = { tokens: ThemeTokens | null; adjustments: Adjustment[]; notes: string[] };

type Rule = { selector: string; declarations: Map<string, string> };

const rootSelectors = new Set([':root', 'html', 'body', '*', ':host']);

/** Each innermost `selector { body }` of a style sheet, in one pass over its braces. */
function* blocksOf(css: string): Generator<[selector: string, body: string]> {
  let afterBrace = 0;
  let open: { selector: string; bodyStart: number } | undefined;
  for (const { 0: brace, index } of css.matchAll(/[{}]/g)) {
    if (brace === '{') {
      open = { selector: css.slice(afterBrace, index), bodyStart: index + 1 };
    } else if (open) {
      yield [open.selector, css.slice(open.bodyStart, index)];
      open = undefined;
    }
    afterBrace = index + 1;
  }
}

function parseRules(css: string): Rule[] {
  const [urls, rest] = closedPart(withoutSpans(css, markedSpans(css, '/*', '*/'), ''), ')');
  const text = urls.replace(/url\([^)]*\)/gi, 'url()') + rest;
  const rules: Rule[] = [];
  for (const [before, body] of blocksOf(text)) {
    const selector = before.trim();
    if (selector === '' || selector.startsWith('@')) continue;
    const declarations = new Map<string, string>();
    for (const part of body.split(';')) {
      const colon = part.indexOf(':');
      if (colon < 1) continue;
      const name = part.slice(0, colon).trim().toLowerCase();
      const value = part
        .slice(colon + 1)
        .replace(/!important/i, '')
        .trim();
      if (name !== '' && value !== '' && !declarations.has(name)) declarations.set(name, value);
    }
    rules.push({ selector, declarations });
  }
  return rules;
}

const named: Record<string, string> = { white: '#ffffff', black: '#000000' };

/** Parses one colour (hex, rgb, hsl, white, black). Translucent, `var()` and unknown values give null. */
export function parseColour(text: string): string | null {
  const value = text.trim().toLowerCase();
  // No colour is this long, and the function pattern below backtracks on a long one that never closes.
  if (value.length > 200) return null;
  if (value in named) return named[value] ?? null;
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1];
  if (hex !== undefined) {
    if (hex.length === 3 || hex.length === 4) {
      if (hex.length === 4 && hex[3] !== 'f') return null;
      return `#${[...hex.slice(0, 3)].map((c) => c + c).join('')}`;
    }
    if (hex.length === 6) return `#${hex}`;
    if (hex.length === 8) return hex.slice(6) === 'ff' ? `#${hex.slice(0, 6)}` : null;
    return null;
  }
  const fn = /^(rgba?|hsla?)\(\s*([^)]*)\)$/.exec(value);
  if (!fn) return null;
  const numbers = (fn[2] ?? '').split(/[\s,/]+/).filter((part) => part !== '');
  const alpha = numbers[3];
  if (alpha !== undefined && Number.parseFloat(alpha) < (alpha.endsWith('%') ? 100 : 1))
    return null;
  const [a, b, c] = numbers.slice(0, 3).map((part) => Number.parseFloat(part));
  if (a === undefined || b === undefined || c === undefined || [a, b, c].some(Number.isNaN))
    return null;
  if (fn[1]?.startsWith('rgb')) {
    const scale = (numbers[0] ?? '').endsWith('%') ? 2.55 : 1;
    return rgbToHex([(a * scale) / 255, (b * scale) / 255, (c * scale) / 255]);
  }
  const [s, l] = [clamp01(b / 100), clamp01(c / 100)];
  const k = (n: number) => (n + a / 30) % 12;
  const f = (n: number) =>
    l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return rgbToHex([f(0), f(8), f(4)]);
}

const colourPattern = /#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?)\([^()]*\)|\b(?:white|black)\b/gi;

function coloursIn(value: string): string[] {
  return (value.match(colourPattern) ?? []).flatMap((part) => {
    const colour = parseColour(part);
    return colour === null ? [] : [colour];
  });
}

const isSaturated = (hex: string) => {
  const { c, l } = toOklch(hex);
  return c >= 0.05 && l > 0.15 && l < 0.95;
};

function attributeOf(tag: string, name: string): string | null {
  const match = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null;
}

function themeColourMeta(html: string): string | null {
  for (const tag of closedPart(html, '>')[0].match(/<meta\b[^>]*>/gi) ?? []) {
    if (attributeOf(tag, 'name')?.toLowerCase() !== 'theme-color') continue;
    const colour = parseColour(attributeOf(tag, 'content') ?? '');
    if (colour !== null) return colour;
  }
  return null;
}

const selectorName = /(?:^|[\s,>.#])([\w-]+)(?=$|[\s,>.:#[])/g;

/** Whether a selector names links or buttons: `a`, or a name holding btn, button or cta. */
function isButtonSelector(selector: string): boolean {
  for (const [, name = ''] of selector.matchAll(selectorName)) {
    if (name.toLowerCase() === 'a' || /btn|button|cta/i.test(name)) return true;
  }
  return false;
}

function pxOf(value: string): number | null {
  const first = value.trim().split(/[\s/]+/)[0] ?? '';
  if (first.length > 32) return null;
  const match = /^(\d*\.?\d+)(px|rem|em|%)?$/.exec(first);
  if (!match) return null;
  const number = Number.parseFloat(match[1] ?? '');
  if (match[2] === '%') return number >= 50 ? maxRadius : null;
  return match[2] === 'rem' || match[2] === 'em' ? number * 16 : number;
}

// A custom property longer than any colour or font list is not filled in: repeating it would make a value huge.
const MAX_VAR_LENGTH = 500;

/** `value` with each `var(--name)` replaced by that custom property's value. */
function withVars(value: string, vars: Map<string, string>): string {
  const [called, rest] = closedPart(value, ')');
  return (
    called.replace(/var\(\s*(--[\w-]+)[^)]*\)/g, (_, name: string) => {
      const found = vars.get(name) ?? '';
      return found.length > MAX_VAR_LENGTH ? '' : found;
    }) + rest
  );
}

const generic = (families: string[]): ThemeTokens['font']['generic'] => {
  if (families.some((f) => f === 'monospace' || f === 'ui-monospace')) return 'mono';
  if (families.some((f) => f === 'serif' || f === 'ui-serif')) return 'serif';
  return 'sans';
};

function readFont(
  value: string | undefined,
  vars: Map<string, string>,
): ThemeTokens['font'] | null {
  if (value === undefined) return null;
  const resolved = withVars(value, vars);
  const families = resolved
    .split(',')
    .map((part) =>
      part
        .trim()
        .replace(/^["']|["']$/g, '')
        .toLowerCase(),
    )
    .filter((part) => part !== '');
  if (families.length === 0) return null;
  const kind = generic(families);
  const genericNames = new Set([
    'sans-serif',
    'serif',
    'monospace',
    'system-ui',
    'ui-sans-serif',
    'ui-serif',
    'ui-monospace',
    'cursive',
    'fantasy',
    'inherit',
    'initial',
  ]);
  const first = families.find((family) => !genericNames.has(family) && !family.startsWith('-'));
  if (first === undefined || first === 'pretendard' || first === 'pretendard variable')
    return { name: null, generic: kind };
  const exact = freeFonts.find((font) => font.toLowerCase() === first);
  return { name: exact ?? closestFreeFont[first] ?? null, generic: kind };
}

const defaults = { background: '#ffffff', foreground: '#262626' };

/**
 * Reads the look of one page: HTML (for the `theme-color` meta and inline `<style>`) and its stylesheets' text.
 * Without a usable brand colour the answer has no tokens and the default theme stays.
 */
export function extractTheme(source: PageSource): Extraction {
  const notes: string[] = [];
  const css = [
    ...Array.from(tagBlocks(source.html, 'style'), ({ bodyStart, bodyEnd }) =>
      source.html.slice(bodyStart, bodyEnd),
    ),
    ...source.css,
  ];
  const rules = css.flatMap(parseRules);

  const vars = new Map<string, string>();
  for (const rule of rules) {
    if (!rule.selector.split(',').some((part) => rootSelectors.has(part.trim()))) continue;
    for (const [name, value] of rule.declarations) {
      if (name.startsWith('--') && !vars.has(name)) vars.set(name, value);
    }
  }
  const resolve = (value: string | undefined): string | null => {
    if (value === undefined) return null;
    return coloursIn(withVars(value, vars))[0] ?? null;
  };
  const bodyRules = rules.filter((rule) =>
    rule.selector.split(',').some((part) => ['body', 'html'].includes(part.trim())),
  );
  const fromBody = (...names: string[]) => {
    for (const rule of bodyRules) {
      for (const name of names) {
        const colour = resolve(rule.declarations.get(name));
        if (colour !== null) return colour;
      }
    }
    return null;
  };
  const fromVar = (pattern: RegExp) => {
    for (const [name, value] of vars) {
      if (!pattern.test(name)) continue;
      const colour = resolve(value);
      if (colour !== null) return colour;
    }
    return null;
  };

  // Brand colour: the theme-color meta, a brand-like custom property, the commonest saturated colour of buttons and
  // links, then the commonest saturated colour anywhere.
  let brand =
    themeColourMeta(source.html) ??
    (source.themeColor === undefined ? null : parseColour(source.themeColor));
  if (brand !== null) notes.push('Brand colour from the theme-color meta tag');
  if (brand === null) {
    brand = fromVar(/^--(?:[\w-]*-)?(?:primary|brand)(?:-(?:color|colour|500|600))?$/i);
    if (brand !== null) notes.push('Brand colour from a primary or brand custom property');
  }
  const count = (selectorFilter: (selector: string) => boolean) => {
    const counts = new Map<string, number>();
    for (const rule of rules) {
      if (!selectorFilter(rule.selector)) continue;
      for (const name of ['background', 'background-color', 'color', 'border-color']) {
        for (const colour of coloursIn(withVars(rule.declarations.get(name) ?? '', vars))) {
          if (isSaturated(colour)) counts.set(colour, (counts.get(colour) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  if (brand === null) {
    brand = count(isButtonSelector);
    if (brand !== null) notes.push('Brand colour from the most used colour of buttons and links');
  }
  if (brand === null) {
    brand = count(() => true);
    if (brand !== null) notes.push('Brand colour from the most used saturated colour');
  }
  if (brand === null) {
    return {
      tokens: null,
      adjustments: [],
      notes: ['No usable colour found; the default theme stays'],
    };
  }

  const background =
    fromBody('background-color', 'background') ??
    fromVar(/^--(?:[\w-]*-)?(?:background|bg|surface)(?:-color)?$/i);
  const foreground =
    fromBody('color') ?? fromVar(/^--(?:[\w-]*-)?(?:foreground|text|fg|body-color)(?:-color)?$/i);
  if (background === null) notes.push('No page background found; white is used');
  if (foreground === null) notes.push('No text colour found; a dark grey is used');

  const font =
    readFont(
      bodyRules.map((rule) => rule.declarations.get('font-family')).find((v) => v !== undefined),
      vars,
    ) ??
    readFont([...vars].find(([name]) => /font(-family)?(-sans|-body)?$/i.test(name))?.[1], vars);
  if (font?.name === null || font === null)
    notes.push('No free font matches; the default font is used');

  const radii = new Map<number, number>();
  for (const rule of rules) {
    if (!isButtonSelector(rule.selector)) continue;
    const px = pxOf(rule.declarations.get('border-radius') ?? '');
    if (px !== null) {
      const rounded = Math.min(maxRadius, Math.max(0, Math.round(px)));
      radii.set(rounded, (radii.get(rounded) ?? 0) + 1);
    }
  }
  const varRadius = pxOf([...vars].find(([name]) => /radius/i.test(name))?.[1] ?? '');
  const radius =
    [...radii.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ??
    (varRadius === null ? defaultRadius : Math.min(maxRadius, Math.round(varRadius)));

  const lineHeight = Number.parseFloat(
    bodyRules.map((rule) => rule.declarations.get('line-height')).find((v) => v !== undefined) ??
      '',
  );
  const density =
    Number.isNaN(lineHeight) || lineHeight > 4
      ? 'normal'
      : lineHeight < 1.4
        ? 'tight'
        : lineHeight > 1.7
          ? 'loose'
          : 'normal';

  const built = buildTheme({
    background: background ?? defaults.background,
    foreground: foreground ?? defaults.foreground,
    brand,
    radius,
    density,
    font: font ?? { name: null, generic: 'sans' },
  });
  if (built.adjustments.length > 0) {
    notes.push(`Contrast adjusted for ${String(built.adjustments.length)} colours to meet WCAG AA`);
  }
  return { tokens: built.tokens, adjustments: built.adjustments, notes };
}
