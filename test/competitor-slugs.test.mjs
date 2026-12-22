/* competitorSlugs: optional list of direct competitors in the directory
   (lib/validate-app.js). Run: npm test */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsWithAlternativesPage, getApp } from '../src/lib/apps.js';
import { paidAlternatives } from '../src/lib/alt-page.js';
import { COMPETITORS_MAX, validateApp, validateDirectory } from '../src/lib/validate-app.js';

const base = getApp('moz-pro');
const has = (problems, word) => problems.some((p) => p.includes(word));

test('optional: entries without it pass', () => {
  assert.deepEqual(validateApp({ ...base, competitorSlugs: undefined }), []);
  assert.deepEqual(validateApp({ ...base, competitorSlugs: [] }), []);
  assert.deepEqual(validateApp({ ...base, competitorSlugs: ['semrush', 'ahrefs'] }), []);
});

test('shape: slugs only, no self-reference, no duplicates, at most 10', () => {
  assert.equal(COMPETITORS_MAX, 10);
  assert.ok(has(validateApp({ ...base, competitorSlugs: 'semrush' }), 'competitorSlugs'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: ['Semrush'] }), 'competitorSlugs'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: [null] }), 'competitorSlugs'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: ['moz-pro'] }), 'itself'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: ['semrush', 'semrush'] }), 'duplicates'));
  const eleven = Array.from({ length: 11 }, (_, i) => `app-${i}`);
  assert.ok(has(validateApp({ ...base, competitorSlugs: eleven }), 'at most 10'));
  assert.deepEqual(validateApp({ ...base, competitorSlugs: eleven.slice(0, 10) }), []);
});

test('every slug must be an app in the directory', () => {
  const apps = allApps();
  assert.deepEqual(validateDirectory(apps), []);
  const withBad = [...apps.filter((a) => a.slug !== 'moz-pro'), { ...base, competitorSlugs: ['semrush', 'no-such-app'] }];
  assert.deepEqual(validateDirectory(withBad), ['moz-pro: competitorSlugs entry "no-such-app" is not an app in the directory']);
});

test('the directory data: 485 apps carry competitorSlugs, 3,370 links', () => {
  const withList = allApps().filter((a) => a.competitorSlugs !== undefined);
  assert.equal(withList.length, 485);
  assert.equal(withList.reduce((n, a) => n + a.competitorSlugs.length, 0), 3370);
  for (const a of withList) assert.deepEqual(validateApp(a), [], a.slug);
});

test('an app whose own data says sales ended carries a flag, so it is never a paid pick', () => {
  const apps = allApps();
  const ended = apps.filter((a) => /end of sale|no new paid plans|no longer sold to new/i.test(a.pricing?.billingTerms ?? ''));
  assert.ok(ended.some((a) => a.slug === 'smartlook'));
  for (const a of ended) assert.ok(a.discontinued || a.salesEndedOn, a.slug);
  for (const page of appsWithAlternativesPage()) {
    for (const p of paidAlternatives(page, apps)) assert.ok(!ended.includes(p), `${page.slug} -> ${p.slug}`);
  }
});

test('salesEndedOn: a date; the app leaves the paid lists', () => {
  const smartlook = getApp('smartlook');
  assert.equal(smartlook.salesEndedOn, '2026-05-31');
  assert.equal(smartlook.discontinued, undefined);
  for (const bad of ['May 2026', true, 20260531, '']) assert.ok(has(validateApp({ ...base, salesEndedOn: bad }), 'salesEndedOn'), String(bad));
  assert.deepEqual(validateApp({ ...base, salesEndedOn: null }), []);
  const page = { slug: 'me', name: 'Me', category: 'c', competitorSlugs: ['closed', 'open'] };
  const rival = (slug, extra) => ({ slug, name: slug, domain: `${slug}.com`, category: 'c', ...extra });
  assert.deepEqual(paidAlternatives(page, [page, rival('closed', { salesEndedOn: '2026-05-31' }), rival('open')]).map((a) => a.slug), ['open']);
  // One reader (isClosedToNew) and the validator; everything else asks isClosedToNew.
  const readers = globSync('{src,public/js,scripts}/**/*.{astro,js,mjs}').filter((f) => readFileSync(f, 'utf8').includes('app.salesEndedOn'));
  assert.deepEqual(readers.sort(), ['src/lib/apps.js', 'src/lib/validate-app.js']);
});
