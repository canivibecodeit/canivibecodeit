/* Trailing-slash twins (lib/trailing-slash.js and its hook in middleware.js):
   page paths ending in a slash answer one 301 to the bare path; checkout,
   webhooks, sign-in, admin and the token pages are served exactly as they
   were. The middleware is run for real with a stub render. Run: npm test */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { canonicalPath, trailingSlashTarget } from '../src/lib/trailing-slash.js';

const u = (p) => new URL(p, 'https://canivibecodeit.com');

test('page paths with a trailing slash map to the bare path, query kept', () => {
  assert.equal(trailingSlashTarget('GET', u('/moz-pro/')), '/moz-pro');
  assert.equal(trailingSlashTarget('HEAD', u('/moz-pro/')), '/moz-pro');
  assert.equal(trailingSlashTarget('GET', u('/moz-pro/?ref=twitter&x=1')), '/moz-pro?ref=twitter&x=1');
  assert.equal(trailingSlashTarget('GET', u('/moz-pro/alternatives/')), '/moz-pro/alternatives');
  assert.equal(trailingSlashTarget('GET', u('/category/seo-marketing//')), '/category/seo-marketing');
  assert.equal(trailingSlashTarget('GET', u('/sponsor/')), '/sponsor');
  assert.equal(trailingSlashTarget('GET', u('/thebuildgames/')), '/thebuildgames');
  assert.equal(trailingSlashTarget('GET', u('/no-such-app/')), '/no-such-app');
});

test('left alone: root, bare paths, other methods', () => {
  assert.equal(trailingSlashTarget('GET', u('/')), null);
  assert.equal(trailingSlashTarget('GET', u('/?q=x')), null);
  assert.equal(trailingSlashTarget('GET', u('/moz-pro')), null);
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    assert.equal(trailingSlashTarget(m, u('/moz-pro/')), null, m);
  }
});

test('left alone: api, provider callbacks, private and token pages', () => {
  for (const p of [
    '/api/sponsor/webhook/',
    '/api/thebuildgames/webhook/',
    '/api/sponsor/checkout/',
    '/api/auth/callback/google/?code=x&state=y',
    '/api/auth/sign-in/social/',
    '/api/rec/tap/?p=rail',
    '/ph/e/',
    '/_astro/',
    '/_image/',
    '/admin/',
    '/admin/sponsors/?token=x',
    '/admin/decide/?id=1&action=approve&sig=x',
    '/sponsor/details/?t=x&session_id=cs_test',
    '/sponsor/stats/?t=x',
    '/thebuildgames/details/?token=x',
    '/thebuildgames/entry/x/',
    '/account/',
    '/signin/',
    '/studies/p/token/slug/',
  ]) {
    assert.equal(trailingSlashTarget('GET', u(p)), null, p);
  }
});

test('never a Location that points off the site', () => {
  assert.equal(trailingSlashTarget('GET', new URL('https://canivibecodeit.com//evil.example/')), null);
  assert.equal(trailingSlashTarget('GET', new URL('https://canivibecodeit.com/\\evil.example/')), null);
  assert.equal(trailingSlashTarget('GET', new URL('https://canivibecodeit.com///')), null);
});

test('canonical path: no trailing slash, one leading slash', () => {
  assert.equal(canonicalPath('/'), '/');
  assert.equal(canonicalPath('/moz-pro'), '/moz-pro');
  assert.equal(canonicalPath('/moz-pro/'), '/moz-pro');
  assert.equal(canonicalPath('/moz-pro//'), '/moz-pro');
  assert.equal(canonicalPath('/admin/sponsors/'), '/admin/sponsors');
  assert.equal(canonicalPath('//'), '/');
  assert.equal(new URL(canonicalPath('//evil.example/'), 'https://canivibecodeit.com').host, 'canivibecodeit.com');
});

/* ---------- the middleware itself ---------- */

let dataDir;
let onRequest;
before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'cvci-slash-'));
  process.env.DATA_DIR = dataDir;
  ({ onRequest } = await import('../src/middleware.js'));
});
after(() => rmSync(dataDir, { recursive: true, force: true }));

async function run(method, p, body) {
  const url = new URL(p, 'https://canivibecodeit.com');
  const request = new Request(url, { method, body, headers: body ? { 'content-type': 'application/json' } : {} });
  let rendered = 0;
  const res = await onRequest(
    { request, url, isPrerendered: false, locals: {}, clientAddress: '127.0.0.1' },
    () => {
      rendered++;
      return new Response('rendered', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    }
  );
  return { res, rendered };
}

test('middleware: a slash twin gets one 301 and is never rendered', async () => {
  for (const method of ['GET', 'HEAD']) {
    const { res, rendered } = await run(method, '/moz-pro/?ref=x');
    assert.equal(res.status, 301);
    assert.equal(res.headers.get('location'), '/moz-pro?ref=x');
    assert.equal(rendered, 0);
  }
  const target = await run('GET', '/moz-pro');
  assert.equal(target.res.status, 200);
  assert.equal(target.rendered, 1);
});

test('middleware: checkout, webhooks, sign-in and admin reach their handler unchanged', async () => {
  const cases = [
    ['POST', '/api/sponsor/checkout', '{"slot":"L1"}'],
    ['POST', '/api/sponsor/checkout/', '{"slot":"L1"}'],
    ['POST', '/api/sponsor/webhook', '{}'],
    ['POST', '/api/sponsor/webhook/', '{}'],
    ['POST', '/api/thebuildgames/webhook', '{}'],
    ['POST', '/api/thebuildgames/bid', '{}'],
    ['POST', '/api/sponsor/details', '{}'],
    ['POST', '/api/sponsor/cancel', '{}'],
    ['POST', '/api/sponsor/admin', '{}'],
    ['POST', '/moz-pro/', '{}'],
    ['GET', '/api/auth/callback/github?code=x&state=y'],
    ['GET', '/api/auth/callback/google/?code=x&state=y'],
    ['GET', '/signin'],
    ['GET', '/signin/'],
    ['GET', '/admin/sponsors?token=x'],
    ['GET', '/admin/sponsors/?token=x'],
    ['GET', '/admin/decide?id=1&action=approve&sig=x'],
    ['GET', '/sponsor/details?t=x&session_id=cs_test_1'],
    ['GET', '/sponsor/details/?t=x&session_id=cs_test_1'],
    ['GET', '/sponsor/stats/?t=x'],
    ['GET', '/thebuildgames/details?token=x&session_id=cs_test_1'],
    ['GET', '/thebuildgames?paid=0'],
    ['GET', '/sponsor'],
  ];
  for (const [method, p, body] of cases) {
    const { res, rendered } = await run(method, p, body);
    assert.equal(rendered, 1, `${method} ${p} reached its handler`);
    assert.equal(res.status, 200, `${method} ${p}`);
    assert.equal(res.headers.get('location'), null, `${method} ${p}`);
  }
});

test('middleware: one 301 hop from /security and /security/', async () => {
  for (const p of ['/security', '/security/']) {
    const { res, rendered } = await run('GET', p);
    assert.equal(res.status, 301, p);
    assert.equal(res.headers.get('location'), '/category/security', p);
    assert.equal(rendered, 0);
  }
});
