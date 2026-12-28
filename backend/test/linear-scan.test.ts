import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractTheme, parseColour } from '../src/theme-tokens.js';
import { htmlToText } from '../src/web-page.js';

// Worst cases for a fetched page or style sheet (#515): marks that open and never close. Read in one pass, each takes
// milliseconds; reading the rest of the text again from every mark takes minutes, far over the limit here.
const LIMIT_MS = 3000;
const HTML_SIZE = 2 * 1024 * 1024;
const CSS_SIZE = 1024 * 1024;

const fill = (part: string, size: number) => part.repeat(Math.ceil(size / part.length));

function within(name: string, run: () => unknown) {
  const start = performance.now();
  run();
  const spent = performance.now() - start;
  assert.ok(spent < LIMIT_MS, `${name} took ${String(Math.round(spent))} ms`);
}

for (const part of ['<!--', '<script>', '<style>a', '<', '<h1 ', '<li ', '<nav ']) {
  test(
    `htmlToText reads a 2 MB page of unclosed "${part}" in one pass`,
    { timeout: 60_000 },
    () => {
      const html = fill(part, HTML_SIZE);
      within(part, () => htmlToText(html));
    },
  );
}

const sheets = {
  'no braces': fill('a', CSS_SIZE),
  'open braces': fill('a{', CSS_SIZE),
  'unclosed comments': fill('/*', CSS_SIZE),
  'unclosed url()': fill('url(', CSS_SIZE),
  'unclosed var()': `body{color:${fill('var(--a', CSS_SIZE)}}`,
  'unclosed rgb()': `body{color:${fill('rgb(', CSS_SIZE)}}`,
  'a long number': `a{border-radius:${fill('1', CSS_SIZE)}x;color:#0a4fd6}`,
  'a long selector': `${fill('btn', CSS_SIZE)}!{color:#0a4fd6}`,
  'a var used often': `:root{--a:${fill('x', CSS_SIZE / 2)}}body{color:${fill('var(--a)', CSS_SIZE / 2)}}`,
};
for (const [name, css] of Object.entries(sheets)) {
  test(`a style sheet with ${name} is read in one pass`, { timeout: 60_000 }, () => {
    within(name, () => extractTheme({ html: '', css: [css] }));
  });
}

test(
  'a page of unclosed tags and a long colour value are read in one pass',
  { timeout: 60_000 },
  () => {
    for (const part of ['<style>', '<meta ']) {
      const html = fill(part, HTML_SIZE);
      within(part, () => extractTheme({ html, css: [] }));
    }
    within('rgb(', () => parseColour(`rgb(${fill(' ', CSS_SIZE)}`));
  },
);

test('closed comments, blocks and tags are still removed', () => {
  assert.equal(htmlToText('a<!-- x -->b<script>y</script >c<nav>z</nav>d<p>e'), 'a b c d e');
  assert.equal(htmlToText('a <!-- never closed'), 'a <!-- never closed');
});
