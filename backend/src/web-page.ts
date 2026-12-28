import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

import { closedPart, markedSpans, tagBlocks, withoutSpans } from './linear-scan.js';

// A guarded reader for public web pages (#458, docs/decisions/0003-reading-external-pages.md). The owner pastes a link
// to a job posting or a company homepage; fetching an arbitrary URL from the server can reach internal addresses
// (SSRF), so every step is checked here: the scheme, the resolved addresses, every redirect, the size and the time.

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_CSS_BYTES = 1024 * 1024;
const MAX_STYLESHEETS = 10;
const TIMEOUT_MS = 10_000;

export type WebPageErrorCode =
  | 'invalid_url'
  | 'blocked_address'
  | 'unresolved'
  | 'timeout'
  | 'too_large'
  | 'not_html'
  | 'refused'
  | 'too_many_redirects'
  | 'unreachable';

export class WebPageError extends Error {
  constructor(
    readonly code: WebPageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'WebPageError';
  }
}

// --- addresses ---------------------------------------------------------------------------------------------------

function ipv4ToInt(address: string): number {
  return address.split('.').reduce((total, part) => total * 256 + Number(part), 0);
}

const BLOCKED_V4: [string, number][] = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, including the cloud metadata address 169.254.169.254
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
];

function blockedV4(address: string): boolean {
  const value = ipv4ToInt(address);
  return BLOCKED_V4.some(([base, bits]) => {
    const size = 2 ** (32 - bits);
    return Math.floor(value / size) === Math.floor(ipv4ToInt(base) / size);
  });
}

/** Expands an IPv6 address into its eight 16-bit groups, or undefined when it is not valid. */
function ipv6Groups(address: string): number[] | undefined {
  let text = address.toLowerCase();
  const zone = text.indexOf('%');
  if (zone >= 0) text = text.slice(0, zone);
  // A trailing dotted IPv4 part (::ffff:10.0.0.1) becomes two groups.
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (!net.isIPv4(tail)) return undefined;
    const v4 = ipv4ToInt(tail);
    text = `${text.slice(0, lastColon + 1)}${Math.floor(v4 / 65536).toString(16)}:${(v4 % 65536).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return undefined;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return undefined;
  const groups = [...head, ...Array<string>(fill).fill('0'), ...rest].map((part) =>
    parseInt(part, 16),
  );
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff)
    ? groups
    : undefined;
}

function blockedV6(address: string): boolean {
  const groups = ipv6Groups(address);
  if (!groups) return true; // anything that cannot be read is refused
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  const v4 = (high: number, low: number) =>
    `${String(high >> 8)}.${String(high & 255)}.${String(low >> 8)}.${String(low & 255)}`;
  const upperZero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0;
  // :: and ::1
  if (upperZero && g4 === 0 && g5 === 0 && g6 === 0 && g7 <= 1) return true;
  // IPv4-mapped (::ffff:a.b.c.d), IPv4-compatible (::a.b.c.d) and the NAT64 prefix 64:ff9b::/96 carry an IPv4 address.
  if (upperZero && g4 === 0 && (g5 === 0xffff || g5 === 0)) return blockedV4(v4(g6, g7));
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return blockedV4(v4(g6, g7));
  }
  if (g0 === 0x2002) return blockedV4(v4(g1, g2)); // 6to4 embeds the IPv4 address
  if ((g0 & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((g0 & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g0 & 0xffc0) === 0xfec0) return true; // site-local fec0::/10 (deprecated)
  if ((g0 & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // documentation
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // discard-only
  return false;
}

/** True for any address the reader must never connect to (loopback, private, link-local, CGNAT, multicast, metadata). */
export function isBlockedAddress(address: string): boolean {
  if (net.isIPv4(address)) return blockedV4(address);
  if (net.isIPv6(address)) return blockedV6(address);
  return true;
}

// --- transport (replaceable in tests) -----------------------------------------------------------------------------

export type RawResponse = {
  status: number;
  headers: Record<string, string | undefined>;
  body: AsyncIterable<Uint8Array>;
  /** Stops the transfer early. */
  destroy: () => void;
};

export type WebPageDeps = {
  /** All addresses a host name resolves to. */
  resolve: (host: string) => Promise<string[]>;
  /** One GET to an already checked address. Never follows a redirect. */
  request: (target: {
    url: URL;
    address: string;
    signal: AbortSignal;
    accept: string;
  }) => Promise<RawResponse>;
};

const realDeps: WebPageDeps = {
  async resolve(host) {
    const found = await dns.lookup(host, { all: true, verbatim: true });
    return found.map((entry) => entry.address);
  },
  request({ url, address, signal, accept }) {
    return new Promise((resolve, reject) => {
      const client = url.protocol === 'https:' ? https : http;
      const request = client.request(
        url,
        {
          method: 'GET',
          signal,
          headers: {
            accept,
            'accept-language': 'ko,en;q=0.8',
            'user-agent': 'dev-career-portfolio-reader/1.0',
          },
          // The connection goes to the address that was checked, whatever the name resolves to a second time.
          // TLS still validates the certificate against the host name in the URL.
          lookup: (_host, options, callback) => {
            const family = net.isIPv6(address) ? 6 : 4;
            if (options.all) {
              (callback as unknown as (e: null, a: { address: string; family: number }[]) => void)(
                null,
                [{ address, family }],
              );
            } else {
              callback(null, address, family);
            }
          },
        },
        (response) => {
          const headers: Record<string, string | undefined> = {};
          for (const [name, value] of Object.entries(response.headers)) {
            headers[name] = Array.isArray(value) ? value.join(', ') : value;
          }
          resolve({
            status: response.statusCode ?? 0,
            headers,
            body: response,
            destroy: () => {
              response.destroy();
            },
          });
        },
      );
      request.on('error', reject);
      request.end();
    });
  },
};

// --- fetching ----------------------------------------------------------------------------------------------------

function parseUrl(text: string): URL {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    throw new WebPageError(
      'invalid_url',
      'Enter a full web address that starts with http:// or https://',
    );
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new WebPageError('invalid_url', 'Only http:// and https:// addresses can be read');
  }
  if (url.username || url.password) {
    throw new WebPageError('invalid_url', 'The address must not contain a user name or password');
  }
  return url;
}

/** Resolves the host and returns one address, refusing the whole host when any answer is blocked. */
async function checkedAddress(url: URL, deps: WebPageDeps): Promise<string> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const blocked = new WebPageError(
    'blocked_address',
    'That address points to a private or internal network and cannot be read',
  );
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw blocked;
    return host;
  }
  let addresses: string[];
  try {
    addresses = await deps.resolve(host);
  } catch {
    throw new WebPageError('unresolved', 'The site address could not be found');
  }
  if (addresses.length === 0)
    throw new WebPageError('unresolved', 'The site address could not be found');
  // One private answer among public ones is refused too: a name that can resolve inside is not trusted.
  if (addresses.some(isBlockedAddress)) throw blocked;
  return addresses[0] as string;
}

async function readBody(response: RawResponse, limit: number): Promise<string> {
  const declared = Number(response.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    response.destroy();
    throw new WebPageError('too_large', 'The page is too large to read');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) {
      response.destroy();
      throw new WebPageError('too_large', 'The page is too large to read');
    }
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8').decode(Buffer.concat(chunks));
}

/** One guarded GET with manual redirects; every hop is checked again. */
async function fetchText(
  start: URL,
  allowedType: 'text/html' | 'text/css',
  limit: number,
  deps: WebPageDeps,
  signal: AbortSignal,
): Promise<{ text: string; url: URL }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const address = await checkedAddress(url, deps);
    let response: RawResponse;
    try {
      response = await deps.request({
        url,
        address,
        signal,
        accept: allowedType === 'text/html' ? 'text/html,application/xhtml+xml' : 'text/css',
      });
    } catch (error) {
      if (signal.aborted) throw new WebPageError('timeout', 'The site took too long to answer');
      if (error instanceof WebPageError) throw error;
      throw new WebPageError('unreachable', 'The site could not be reached');
    }
    if (response.status >= 300 && response.status < 400 && response.headers['location']) {
      response.destroy();
      let next: URL;
      try {
        next = parseUrl(new URL(response.headers['location'], url).toString());
      } catch {
        throw new WebPageError('refused', 'The site redirected to an address that cannot be read');
      }
      url = next;
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      response.destroy();
      throw new WebPageError(
        'refused',
        `The site refused the request (status ${String(response.status)}). Paste the text instead.`,
      );
    }
    const type = (response.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase();
    const okType =
      type === allowedType || (allowedType === 'text/html' && type === 'application/xhtml+xml');
    if (!okType) {
      response.destroy();
      throw new WebPageError(
        'not_html',
        allowedType === 'text/html'
          ? 'The address is not a web page (HTML)'
          : 'A linked stylesheet is not CSS',
      );
    }
    try {
      return { text: await readBody(response, limit), url };
    } catch (error) {
      if (signal.aborted) throw new WebPageError('timeout', 'The site took too long to answer');
      if (error instanceof WebPageError) throw error;
      throw new WebPageError('unreachable', 'The site could not be read to the end');
    }
  }
  throw new WebPageError('too_many_redirects', 'The address redirects too many times');
}

// --- HTML to text -------------------------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
  ndash: '–',
  mdash: '—',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code =
        name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const DROPPED = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'nav',
  'footer',
  'header',
  'form',
  'iframe',
  'head',
];

/** Readable text from HTML: headings and list items keep their structure as Markdown-like lines. */
export function htmlToText(html: string): string {
  let text = withoutSpans(html, markedSpans(html, '<!--', '-->'), ' ');
  for (const tag of DROPPED) {
    text = withoutSpans(text, tagBlocks(text, tag), ' ');
  }
  const [tagged, rest] = closedPart(text, '>');
  text =
    tagged
      .replace(/<h([1-6])\b[^>]*>/gi, (_m, level: string) => `\n\n${'#'.repeat(Number(level))} `)
      .replace(/<\/h[1-6]\s*>/gi, '\n\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|ul|ol|table|tr|dl|dt|dd|blockquote|pre)\s*>/gi, '\n\n')
      .replace(/<\/(td|th)\s*>/gi, ' | ')
      .replace(/<[^>]*>/g, ' ') + rest;
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/[ \t\r\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pageTitle(html: string): string {
  for (const { bodyStart, bodyEnd } of tagBlocks(html, 'title')) {
    return decodeEntities(html.slice(bodyStart, bodyEnd)).replace(/\s+/g, ' ').trim();
  }
  return '';
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value === undefined ? undefined : decodeEntities(value);
}

function themeColor(html: string): string | undefined {
  for (const tag of closedPart(html, '>')[0].match(/<meta\b[^>]*>/gi) ?? []) {
    if (attribute(tag, 'name')?.toLowerCase() === 'theme-color') {
      const content = attribute(tag, 'content')?.trim();
      if (content) return content;
    }
  }
  return undefined;
}

function stylesheetUrls(html: string, base: URL): URL[] {
  const found: URL[] = [];
  for (const tag of closedPart(html, '>')[0].match(/<link\b[^>]*>/gi) ?? []) {
    const rel = attribute(tag, 'rel')?.toLowerCase().split(/\s+/) ?? [];
    const href = attribute(tag, 'href');
    if (!rel.includes('stylesheet') || !href) continue;
    try {
      const url = new URL(href, base);
      if (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        !found.some((u) => u.href === url.href)
      ) {
        found.push(url);
      }
    } catch {
      // A broken link is skipped.
    }
    if (found.length >= MAX_STYLESHEETS) break;
  }
  return found;
}

/** The text of each `<style>` block, with the same size limit per block and the same count limit as linked stylesheets. */
function inlineStyles(html: string): string[] {
  const found: string[] = [];
  for (const { bodyStart, bodyEnd } of tagBlocks(html, 'style')) {
    const css = html.slice(bodyStart, bodyEnd).trim();
    // A block over the limit is skipped, like a linked stylesheet that is too large.
    if (!css || Buffer.byteLength(css) > MAX_CSS_BYTES) continue;
    found.push(css);
    if (found.length >= MAX_STYLESHEETS) break;
  }
  return found;
}

// --- entry point -------------------------------------------------------------------------------------------------

export type WebPageKind = 'posting' | 'homepage';

export type WebPageResult = {
  url: string;
  title: string;
  text: string;
  /** True when the page has almost no readable text: it probably needs JavaScript, or blocks readers. */
  needsPastedText: boolean;
  themeColor?: string;
  stylesheets?: { url: string; css: string }[];
  /** The contents of the page's own `<style>` blocks (homepage reads only). */
  inlineStyles?: string[];
};

/** Below this many characters of text the page is treated as unreadable (a JavaScript shell or a block page). */
const MIN_READABLE_CHARS = 200;

export async function readWebPage(
  rawUrl: string,
  kind: WebPageKind,
  deps: WebPageDeps = realDeps,
  timeoutMs: number = TIMEOUT_MS,
): Promise<WebPageResult> {
  const start = parseUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const page = await fetchText(start, 'text/html', MAX_HTML_BYTES, deps, controller.signal);
    const text = htmlToText(page.text);
    const result: WebPageResult = {
      url: page.url.href,
      title: pageTitle(page.text),
      text,
      needsPastedText: text.length < MIN_READABLE_CHARS,
    };
    if (kind === 'homepage') {
      const color = themeColor(page.text);
      if (color) result.themeColor = color;
      const stylesheets: { url: string; css: string }[] = [];
      for (const sheet of stylesheetUrls(page.text, page.url)) {
        try {
          const css = await fetchText(sheet, 'text/css', MAX_CSS_BYTES, deps, controller.signal);
          stylesheets.push({ url: css.url.href, css: css.text });
        } catch (error) {
          // A time limit ends the whole read; any other broken stylesheet is skipped.
          if (error instanceof WebPageError && error.code === 'timeout') throw error;
        }
      }
      result.stylesheets = stylesheets;
      result.inlineStyles = inlineStyles(page.text);
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
