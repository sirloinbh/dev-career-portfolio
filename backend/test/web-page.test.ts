import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import {
  htmlToText,
  isBlockedAddress,
  type RawResponse,
  readWebPage,
  type WebPageDeps,
  WebPageError,
} from '../src/web-page.js';
import { listenForFetch } from './helpers.js';

// #458: no network. The resolver and the transport are fakes.
function response(
  body: string | (() => AsyncIterable<Uint8Array>),
  headers: Record<string, string> = { 'content-type': 'text/html; charset=utf-8' },
  status = 200,
): RawResponse {
  const bytes = new TextEncoder();
  return {
    status,
    headers,
    body:
      typeof body === 'string'
        ? (async function* () {
            yield bytes.encode(body);
          })()
        : body(),
    destroy: () => undefined,
  };
}

function deps(
  pages: Record<string, () => RawResponse>,
  dnsAnswers: Record<string, string[] | (() => string[])> = {},
  seen: string[] = [],
): WebPageDeps {
  return {
    resolve: (host) => {
      const answer = dnsAnswers[host] ?? ['93.184.216.34'];
      return Promise.resolve(typeof answer === 'function' ? answer() : answer);
    },
    request: ({ url, address }) => {
      seen.push(`${url.href}@${address}`);
      const page = pages[url.href];
      return page ? Promise.resolve(page()) : Promise.reject(new Error('no such page'));
    },
  };
}

async function refused(promise: Promise<unknown>, code: string) {
  await assert.rejects(
    promise,
    (error: unknown) => error instanceof WebPageError && error.code === code,
  );
}

test('every private, loopback, link-local, CGNAT, multicast and metadata address is blocked', () => {
  const blocked = [
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '100.127.255.255',
    '127.0.0.1',
    '127.9.9.9',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '192.0.0.1',
    '198.18.0.1',
    '224.0.0.1',
    '239.1.1.1',
    '240.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fe80::1',
    'fec0::1',
    'fc00::1',
    'fd12:3456::1',
    'ff02::1',
    '2001:db8::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '::127.0.0.1',
    '64:ff9b::a00:1',
    '2002:7f00:1::1',
    'fe80::1%eth0',
  ];
  for (const address of blocked) assert.equal(isBlockedAddress(address), true, address);
  for (const address of [
    '8.8.8.8',
    '93.184.216.34',
    '100.63.255.255',
    '172.32.0.1',
    '2606:4700::1111',
    '::ffff:8.8.8.8',
  ]) {
    assert.equal(isBlockedAddress(address), false, address);
  }
  assert.equal(isBlockedAddress('not-an-ip'), true);
});

test('only http and https addresses without credentials are read', async () => {
  await refused(readWebPage('ftp://example.com/', 'posting', deps({})), 'invalid_url');
  await refused(readWebPage('file:///etc/passwd', 'posting', deps({})), 'invalid_url');
  await refused(readWebPage('example.com', 'posting', deps({})), 'invalid_url');
  await refused(readWebPage('http://user:pw@example.com/', 'posting', deps({})), 'invalid_url');
});

test('an IP literal and a name that resolves inside are refused before any request', async () => {
  const seen: string[] = [];
  await refused(readWebPage('http://127.0.0.1/', 'posting', deps({}, {}, seen)), 'blocked_address');
  await refused(readWebPage('http://[::1]/', 'posting', deps({}, {}, seen)), 'blocked_address');
  await refused(
    readWebPage('http://169.254.169.254/latest/meta-data', 'posting', deps({}, {}, seen)),
    'blocked_address',
  );
  await refused(
    readWebPage(
      'http://evil.test/',
      'posting',
      deps({}, { 'evil.test': ['8.8.8.8', '10.0.0.5'] }, seen),
    ),
    'blocked_address',
  );
  assert.deepEqual(seen, []);
});

test('the connection goes to the checked address, and an unknown name is reported', async () => {
  const seen: string[] = [];
  const page = deps({ 'https://example.com/job': () => response('<h1>Job</h1>') }, {}, seen);
  await readWebPage('https://example.com/job', 'posting', page);
  assert.deepEqual(seen, ['https://example.com/job@93.184.216.34']);
  const failing: WebPageDeps = { ...page, resolve: () => Promise.reject(new Error('ENOTFOUND')) };
  await refused(readWebPage('https://example.com/job', 'posting', failing), 'unresolved');
});

test('a redirect to a private address is refused, and redirects are limited to five', async () => {
  const toPrivate = deps({
    'https://example.com/a': () => response('', { location: 'http://192.168.0.1/admin' }, 302),
  });
  await refused(readWebPage('https://example.com/a', 'posting', toPrivate), 'blocked_address');

  const toName = deps(
    { 'https://example.com/a': () => response('', { location: 'https://internal.test/' }, 301) },
    { 'internal.test': ['10.0.0.9'] },
  );
  await refused(readWebPage('https://example.com/a', 'posting', toName), 'blocked_address');

  const loop = deps({ 'https://example.com/a': () => response('', { location: '/a' }, 302) });
  await refused(readWebPage('https://example.com/a', 'posting', loop), 'too_many_redirects');

  const ok = deps({
    'https://example.com/a': () => response('', { location: '/b' }, 302),
    'https://example.com/b': () => response('<h1>Done</h1>'),
  });
  assert.equal(
    (await readWebPage('https://example.com/a', 'posting', ok)).url,
    'https://example.com/b',
  );
});

test('a DNS answer that changes between checks is caught on the next hop', async () => {
  let calls = 0;
  const changing = deps(
    { 'https://rebind.test/a': () => response('', { location: 'https://rebind.test/b' }, 302) },
    { 'rebind.test': () => (++calls === 1 ? ['93.184.216.34'] : ['127.0.0.1']) },
  );
  await refused(readWebPage('https://rebind.test/a', 'posting', changing), 'blocked_address');
});

test('size limits: a declared length, a stream over the limit, and each stylesheet', async () => {
  await refused(
    readWebPage(
      'https://example.com/',
      'posting',
      deps({
        'https://example.com/': () =>
          response('x', { 'content-type': 'text/html', 'content-length': String(3 * 1024 * 1024) }),
      }),
    ),
    'too_large',
  );
  const big = () =>
    response(() =>
      (async function* () {
        for (let i = 0; i < 3; i += 1) yield new Uint8Array(1024 * 1024);
      })(),
    );
  await refused(
    readWebPage('https://example.com/', 'posting', deps({ 'https://example.com/': big })),
    'too_large',
  );

  const sheets = deps({
    'https://example.com/': () =>
      response('<link rel="stylesheet" href="/big.css"><link rel="stylesheet" href="/ok.css">'),
    'https://example.com/big.css': () =>
      response(
        () =>
          (async function* () {
            yield new Uint8Array(1024 * 1024 + 1);
          })(),
        { 'content-type': 'text/css' },
      ),
    'https://example.com/ok.css': () =>
      response('body{color:#123}', { 'content-type': 'text/css' }),
  });
  const result = await readWebPage('https://example.com/', 'homepage', sheets);
  assert.deepEqual(result.stylesheets, [
    { url: 'https://example.com/ok.css', css: 'body{color:#123}' },
  ]);
});

test('at most ten stylesheets are read', async () => {
  const links = Array.from(
    { length: 15 },
    (_, i) => `<link rel="stylesheet" href="/s${String(i)}.css">`,
  ).join('');
  const pages: Record<string, () => RawResponse> = {
    'https://example.com/': () => response(links),
  };
  for (let i = 0; i < 15; i += 1) {
    pages[`https://example.com/s${String(i)}.css`] = () =>
      response('a{}', { 'content-type': 'text/css' });
  }
  const result = await readWebPage('https://example.com/', 'homepage', deps(pages));
  assert.equal(result.stylesheets?.length, 10);
});

test('the time limit stops a site that never answers', async () => {
  const slow: WebPageDeps = {
    resolve: () => Promise.resolve(['93.184.216.34']),
    request: ({ signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  };
  await refused(readWebPage('https://example.com/', 'posting', slow, 30), 'timeout');
});

test('only HTML is read as a page, a refusing site is reported, and a stylesheet must be CSS', async () => {
  await refused(
    readWebPage(
      'https://example.com/a.pdf',
      'posting',
      deps({
        'https://example.com/a.pdf': () => response('%PDF', { 'content-type': 'application/pdf' }),
      }),
    ),
    'not_html',
  );
  await refused(
    readWebPage(
      'https://example.com/',
      'posting',
      deps({ 'https://example.com/': () => response('no', {}, 403) }),
    ),
    'refused',
  );
  await refused(readWebPage('https://example.com/', 'posting', deps({})), 'unreachable');
  const result = await readWebPage(
    'https://example.com/',
    'homepage',
    deps({
      'https://example.com/': () => response('<link rel="stylesheet" href="/x.css">'),
      'https://example.com/x.css': () => response('<html>', { 'content-type': 'text/html' }),
    }),
  );
  assert.deepEqual(result.stylesheets, []);
});

test('HTML becomes readable text with headings and lists, and the title and theme color are found', async () => {
  const html = `<html><head><title>Backend &amp; Platform | Acme</title><meta name="theme-color" content="#112233">
    <style>.a{}</style><script>var x=1</script></head><body><nav>Menu Home</nav>
    <h1>Backend Engineer</h1><p>We build <b>APIs</b>.</p><h2>Requirements</h2>
    <ul><li>3+ years of Node.js</li><li>SQL &nbsp;experience</li></ul><footer>Copyright</footer></body></html>`;
  const text = htmlToText(html);
  assert.equal(
    text,
    '# Backend Engineer\n\nWe build APIs .\n\n## Requirements\n\n- 3+ years of Node.js\n- SQL experience',
  );
  const posting = await readWebPage(
    'https://example.com/',
    'posting',
    deps({ 'https://example.com/': () => response(html) }),
  );
  assert.equal(posting.title, 'Backend & Platform | Acme');
  assert.equal(posting.stylesheets, undefined);
  assert.equal(posting.themeColor, undefined);
  const home = await readWebPage(
    'https://example.com/',
    'homepage',
    deps({ 'https://example.com/': () => response(html) }),
  );
  assert.equal(home.themeColor, '#112233');
});

test('a page with almost no text asks for pasted text', async () => {
  const shell =
    '<html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
  const result = await readWebPage(
    'https://example.com/',
    'posting',
    deps({ 'https://example.com/': () => response(shell) }),
  );
  assert.equal(result.needsPastedText, true);
  const long = `<p>${'Requirement text. '.repeat(30)}</p>`;
  const full = await readWebPage(
    'https://example.com/',
    'posting',
    deps({ 'https://example.com/': () => response(long) }),
  );
  assert.equal(full.needsPastedText, false);
});

// --- the route ----------------------------------------------------------------------------------------------------

const noDb = { query: () => Promise.reject(new Error('no database')) } as unknown as Pool;

async function post(
  body: unknown,
  webPage: Parameters<typeof createApp>[1] extends infer O
    ? O extends { webPage?: infer W }
      ? W
      : never
    : never,
) {
  const { server, port } = await listenForFetch(() =>
    createApp(noDb, { webPage }).listen(0, '127.0.0.1'),
  );
  try {
    const res = await fetch(`http://127.0.0.1:${String(port)}/api/web-page/read`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  } finally {
    server.close();
  }
}

test('POST /api/web-page/read answers with the page, and with clear English errors', async () => {
  const page = deps({ 'https://example.com/job': () => response('<h1>Job</h1>') });
  const ok = await post({ url: 'https://example.com/job', kind: 'posting' }, { deps: page });
  assert.equal(ok.status, 200);
  assert.equal(ok.json['text'], '# Job');
  assert.equal(ok.json['needsPastedText'], true);

  const blocked = await post({ url: 'http://10.0.0.1/', kind: 'posting' }, { deps: page });
  assert.equal(blocked.status, 400);
  assert.match(String(blocked.json['error']), /private or internal network/);

  const badKind = await post({ url: 'https://example.com/', kind: 'other' }, { deps: page });
  assert.equal(badKind.status, 400);

  const missing = await post({ kind: 'posting' }, { deps: page });
  assert.equal(missing.status, 400);

  const refusedSite = await post(
    { url: 'https://example.com/x', kind: 'posting' },
    { deps: deps({ 'https://example.com/x': () => response('', {}, 403) }) },
  );
  assert.equal(refusedSite.status, 422);
  assert.match(String(refusedSite.json['error']), /Paste the text instead/);
});

test('page reads have their own rate limit', async () => {
  const page = deps({ 'https://example.com/job': () => response('<h1>Job</h1>') });
  const { server, port } = await listenForFetch(() =>
    createApp(noDb, { webPage: { deps: page, readsPerMinute: 2 } }).listen(0, '127.0.0.1'),
  );
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = await fetch(`http://127.0.0.1:${String(port)}/api/web-page/read`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: 'https://example.com/job', kind: 'posting' }),
      });
      statuses.push(res.status);
    }
    assert.deepEqual(statuses, [200, 200, 429]);
  } finally {
    server.close();
  }
});

test('a homepage read returns the inline style blocks, within the stylesheet limits (#483)', async () => {
  const oversize = `a{content:"${'x'.repeat(1024 * 1024)}"}`;
  const many = Array.from({ length: 12 }, (_, i) => `<style>.c${String(i)}{color:#123}</style>`);
  const html = `<html><head><style media="all">:root{--primary:#0a66ff}</style><style></style><style>${oversize}</style>${many.join('')}</head><body>Acme</body></html>`;
  const home = await readWebPage(
    'https://example.com/',
    'homepage',
    deps({ 'https://example.com/': () => response(html) }),
  );
  assert.equal(home.inlineStyles?.length, 10);
  assert.equal(home.inlineStyles?.[0], ':root{--primary:#0a66ff}');
  assert.equal(home.inlineStyles?.[1], '.c0{color:#123}');
  const posting = await readWebPage(
    'https://example.com/',
    'posting',
    deps({ 'https://example.com/': () => response(html) }),
  );
  assert.equal(posting.inlineStyles, undefined);
});
