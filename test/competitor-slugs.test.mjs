/* competitorSlugs: optional list of direct competitors in the directory
   (lib/validate-app.js). Run: npm test */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsWithAlternativesPage, getApp } from '../src/lib/apps.js';
import { paidAlternatives } from '../src/lib/alt-page.js';
import { COMPETITORS_MAX, saysSalesEnded, validateApp, validateDirectory } from '../src/lib/validate-app.js';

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

test('the directory data: 493 apps carry competitorSlugs, 3,377 links', () => {
  const withList = allApps().filter((a) => a.competitorSlugs !== undefined);
  assert.equal(withList.length, 493);
  assert.equal(withList.reduce((n, a) => n + a.competitorSlugs.length, 0), 3377);
  for (const a of withList) assert.deepEqual(validateApp(a), [], a.slug);
});

test('an app whose own data says sales ended carries a flag, so it is never a paid pick', () => {
  const apps = allApps();
  const ended = apps.filter((a) => a.discontinued || a.salesEndedOn || [a.statusNote?.text, a.pricing?.billingTerms, a.pricing?.plan].some(saysSalesEnded));
  for (const slug of ['smartlook', 'lemon-squeezy', 'timeular', 'groove', 'rows', 'mealime-pro', 'lovo']) assert.ok(ended.some((a) => a.slug === slug), slug);
  for (const a of ended) assert.ok(a.discontinued || a.salesEndedOn, a.slug);
  for (const page of appsWithAlternativesPage()) {
    for (const p of paidAlternatives(page, apps)) assert.ok(!ended.includes(p), `${page.slug} -> ${p.slug}`);
  }
});

test('a text that says sales ended needs the flag that keeps the app off paid lists', () => {
  for (const t of [
    'Groove is being replaced by Helply and is closed to new customers.',
    'Acme is no longer sold to new customers.',
    'no new paid plans; end of sale was 2026-05-31',
    'monthly + annual for existing customers; no new EARLY sign-ups',
    'Personal, existing customers only',
    'The vendor stopped selling it in May.',
  ]) assert.equal(saysSalesEnded(t), true, t);
  for (const t of [
    'Cursor was renamed Grok Build on November 30, 2026.',
    'Home Assistant Cloud is now called Home Assistant Link.',
    'monthly + annual; new customers get a 30-day trial',
    'Annual billing is not available on Pro.',
    undefined, null,
  ]) assert.equal(saysSalesEnded(t), false, String(t));
  const says = { text: 'Moz Pro is closed to new customers.', date: '2026-12-22', url: 'https://moz.com/blog' };
  assert.ok(has(validateApp({ ...base, statusNote: says }), 'set salesEndedOn'));
  assert.deepEqual(validateApp({ ...base, statusNote: says, salesEndedOn: '2026-11-01' }), []);
  assert.ok(has(validateApp({ ...base, pricing: { ...base.pricing, plan: 'Standard, existing customers only' } }), 'set salesEndedOn'));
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
