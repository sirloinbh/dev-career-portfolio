import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  buildTheme,
  contrastFailures,
  contrastRatio,
  extractTheme,
  parseColour,
  repairTheme,
  themeTokensSchema,
} from '../src/theme-tokens.js';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/themes/${name}`, import.meta.url), 'utf8');

test('colours are parsed from hex, rgb and hsl; translucent and unknown values are refused', () => {
  assert.equal(parseColour('#0A66FF'), '#0a66ff');
  assert.equal(parseColour('#fff'), '#ffffff');
  assert.equal(parseColour('rgb(230, 57, 70)'), '#e63946');
  assert.equal(parseColour('hsl(0 100% 50%)'), '#ff0000');
  assert.equal(parseColour('rgba(0,0,0,0.5)'), null);
  assert.equal(parseColour('#00000080'), null);
  assert.equal(parseColour('var(--x)'), null);
  assert.equal(parseColour('rebeccapurple'), null);
});

test('contrast ratio follows WCAG', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
  assert.ok(Math.abs(contrastRatio('#777777', '#ffffff') - 4.48) < 0.02);
});

test('a homepage gives its brand colour, a free font, the radius and both modes', () => {
  const { tokens, notes } = extractTheme({ html: fixture('acme.html'), css: [] });
  assert.ok(tokens);
  assert.equal(themeTokensSchema.safeParse(tokens).success, true);
  assert.equal(tokens.light.primary, '#0a66ff');
  assert.equal(tokens.light.background, '#ffffff');
  assert.equal(tokens.radius, 8);
  assert.equal(tokens.density, 'normal');
  // Proxima Nova is paid: the closest free family is used.
  assert.deepEqual(tokens.font, { name: 'Montserrat', generic: 'sans' });
  assert.ok(notes.includes('Brand colour from the theme-color meta tag'));
  // Only styles are read: nothing of the page text is kept.
  assert.ok(!JSON.stringify({ tokens, notes }).includes('slogan'));
  assert.deepEqual(contrastFailures(tokens), []);
});

test('a dark site with custom properties still gets a light set', () => {
  const { tokens } = extractTheme({ html: '', css: [fixture('vars.css')] });
  assert.ok(tokens);
  assert.equal(tokens.dark.background, '#0b0b0f');
  assert.ok(tokens.light.background > '#f0f0f0');
  assert.equal(tokens.radius, 24);
  assert.equal(tokens.density, 'loose');
  assert.deepEqual(tokens.font, { name: 'Lora', generic: 'serif' });
  assert.deepEqual(contrastFailures(tokens), []);
});

test('a page with no saturated colour falls back to the default theme', () => {
  const result = extractTheme({ html: '<p>hello</p>', css: [fixture('grey.css')] });
  assert.equal(result.tokens, null);
  assert.deepEqual(result.notes, ['No usable colour found; the default theme stays']);
  assert.equal(extractTheme({ html: '', css: [] }).tokens, null);
});

test('a brand colour that is too pale is adjusted until it meets AA and the change is listed', () => {
  const { tokens, adjustments } = buildTheme({
    background: '#ffffff',
    foreground: '#cccccc',
    brand: '#ffee00',
    radius: 10,
    density: 'normal',
    font: { name: null, generic: 'sans' },
  });
  assert.deepEqual(contrastFailures(tokens), []);
  assert.ok(adjustments.some((a) => a.token === 'foreground' && a.mode === 'light'));
  assert.ok(adjustments.some((a) => a.token === 'primary' && a.mode === 'light'));
  assert.ok(contrastRatio(tokens.light.foreground, tokens.light.background) >= 4.5);
});

test('every kind of input background ends with a theme that passes', () => {
  for (const background of ['#000000', '#7f7f7f', '#808080', '#ffffff', '#ff00ff', '#00ff00']) {
    for (const foreground of ['#7f7f7f', '#888888', '#101010']) {
      const { tokens } = buildTheme({
        background,
        foreground,
        brand: '#7f7f7f',
        radius: 4,
        density: 'tight',
        font: { name: null, generic: 'mono' },
      });
      assert.deepEqual(contrastFailures(tokens), [], `${background} on ${foreground}`);
    }
  }
});

test('a hand-edited theme is repaired and the schema refuses bad values', () => {
  const { tokens } = buildTheme({
    background: '#ffffff',
    foreground: '#111111',
    brand: '#0a66ff',
    radius: 10,
    density: 'normal',
    font: { name: null, generic: 'sans' },
  });
  const edited = { ...tokens, light: { ...tokens.light, mutedForeground: '#f0f0f0' } };
  assert.ok(contrastFailures(edited).length > 0);
  const repaired = repairTheme(edited);
  assert.deepEqual(contrastFailures(repaired.tokens), []);
  assert.deepEqual(
    repaired.adjustments.map((a) => a.token),
    ['mutedForeground'],
  );

  assert.equal(themeTokensSchema.safeParse({ ...tokens, radius: 25 }).success, false);
  assert.equal(
    themeTokensSchema.safeParse({ ...tokens, font: { name: 'Comic Sans', generic: 'sans' } })
      .success,
    false,
  );
  assert.equal(
    themeTokensSchema.safeParse({ ...tokens, light: { ...tokens.light, primary: 'url(x)' } })
      .success,
    false,
  );
});
