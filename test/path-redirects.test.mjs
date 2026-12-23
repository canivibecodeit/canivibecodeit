/* Fixed redirects (lib/path-redirects.js) and their hook in middleware.js.
   Run: npm test */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ALT_PRODUCT_PAGE_MIN, appsWithAlternativesPage, CATEGORIES, getApp, getProduct } from '../src/lib/apps.js';
import { CLOSING_REDIRECTS, OWN_PLAN_REDIRECTS, PATH_REDIRECTS, pathRedirectTarget } from '../src/lib/path-redirects.js';
import { validateApp } from '../src/lib/validate-app.js';

const u = (p) => new URL(p, 'https://canivibecodeit.com');

test('/security goes to the security category, query kept, GET and HEAD only', () => {
  assert.equal(PATH_REDIRECTS['/security'], '/category/security');
  assert.ok(CATEGORIES.security);
  assert.equal(pathRedirectTarget('GET', u('/security')), '/category/security');
  assert.equal(pathRedirectTarget('HEAD', u('/security/')), '/category/security');
  assert.equal(pathRedirectTarget('GET', u('/security?ref=x')), '/category/security?ref=x');
  assert.equal(pathRedirectTarget('POST', u('/security')), null);
  for (const p of ['/', '/securityx', '/security/x', '/category/security', '/constructor', '/toString']) {
    assert.equal(pathRedirectTarget('GET', u(p)), null, p);
  }
});

test('tools that left the directory lead to a page that exists', () => {
  for (const [from, to] of [['tabby', '/github-copilot/alternatives'], ['glide-free', '/glide'], ['huly', '/linear/alternatives']]) {
    const product = getProduct(from);
    assert.ok(!product || product.pairings.length < ALT_PRODUCT_PAGE_MIN, from);
    assert.equal(PATH_REDIRECTS[`/alternative/${from}`], to);
    const [, slug, sub] = to.split('/');
    assert.ok(getApp(slug));
    if (sub) assert.ok(appsWithAlternativesPage().some((a) => a.slug === slug));
  }
});

test('Scite has one page: the second one leads to it', () => {
  assert.equal(PATH_REDIRECTS['/scite-ai'], '/scite');
  assert.ok(!getApp('scite-ai'));
  assert.ok(getApp('scite').alternatives.length >= 2 && getApp('scite').promptCurated);
});

test('a fixed redirect can never hide an app page', () => {
  for (const from of Object.keys(PATH_REDIRECTS)) assert.equal(getApp(from.slice(1)), undefined, from);
  // one hop: no redirect of any kind points at another one
  const targets = [...Object.values(PATH_REDIRECTS), ...Object.values(CLOSING_REDIRECTS).map((r) => r.to), ...Object.values(OWN_PLAN_REDIRECTS)];
  for (const to of targets) for (const list of [PATH_REDIRECTS, CLOSING_REDIRECTS, OWN_PLAN_REDIRECTS]) assert.ok(!Object.hasOwn(list, to), to);
  assert.ok(validateApp({ ...getApp('notion'), slug: 'security' }).some((p) => p.includes('fixed redirect')));
});

let dataDir;
let onRequest;
before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'cvci-redir-'));
  process.env.DATA_DIR = dataDir;
  ({ onRequest } = await import('../src/middleware.js'));
});
after(() => rmSync(dataDir, { recursive: true, force: true }));

test('middleware: one 301 hop from /security and /security/', async () => {
  for (const p of ['/security', '/security/']) {
    const url = u(p);
    let rendered = 0;
    const res = await onRequest(
      { request: new Request(url), url, isPrerendered: false, locals: {}, clientAddress: '127.0.0.1' },
      () => {
        rendered++;
        return new Response('x');
      }
    );
    assert.equal(res.status, 301, p);
    assert.equal(res.headers.get('location'), '/category/security', p);
    assert.equal(rendered, 0);
  }
});
