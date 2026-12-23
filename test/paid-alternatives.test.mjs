/* Paid alternatives on /<slug>/alternatives (lib/alt-page.js): which apps,
   in which order, from directory data only. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsWithAlternativesPage } from '../src/lib/apps.js';
import { PAID_PICKS_MAX, paidAlternatives, paidListItem, paidPrice, sameProduct } from '../src/lib/alt-page.js';

const mk = (slug, extra = {}) => ({ slug, name: slug, category: 'cat', subcategory: null, priceMonthly: 10, pagePriority: 3, ...extra });

test('rule: competitorSlugs only, in their order, when the app has them', () => {
  const app = mk('me', { competitorSlugs: ['rival', 'other-cat', 'unpriced'], relatedSlugs: ['rel'] });
  const apps = [app, mk('rival'), mk('other-cat', { category: 'elsewhere' }), mk('unpriced', { priceMonthly: null }), mk('rel'), mk('cat-a')];
  assert.deepEqual(paidAlternatives(app, apps).map((a) => a.slug), ['rival', 'other-cat', 'unpriced']);
});

test('rule: otherwise relatedSlugs in the same category only; no other filler', () => {
  const app = mk('me', { subcategory: 'x', relatedSlugs: ['rel', 'rel-far', 'rel-free'] });
  const apps = [app, mk('rel'), mk('rel-far', { category: 'elsewhere' }), mk('rel-free', { priceMonthly: null }), mk('sub', { subcategory: 'x' }), mk('cat-a')];
  assert.deepEqual(paidAlternatives(app, apps).map((a) => a.slug), ['rel', 'rel-free']);
  assert.deepEqual(paidAlternatives(mk('lonely'), [mk('lonely'), mk('cat-a')]), []);
});

test('rule: an empty competitorSlugs means no paid picks, never the related apps', () => {
  const app = mk('me', { competitorSlugs: [], relatedSlugs: ['rel'] });
  assert.deepEqual(paidAlternatives(app, [app, mk('rel')]), []);
  for (const slug of ['promptdc', 'splitwise', 'audiofetcher', 'pbmate']) {
    const a = allApps().find((x) => x.slug === slug);
    assert.deepEqual(a.competitorSlugs, [], slug);
    assert.deepEqual(paidAlternatives(a, allApps()), [], slug);
  }
});

test('skips: the app itself, duplicates, discontinued, unknown slugs; at most 8', () => {
  const app = mk('me', { competitorSlugs: ['me', 'dead', 'ok', 'ok', 'missing', ...Array.from({ length: 10 }, (_, i) => `f${i}`)] });
  const apps = [app, mk('dead', { discontinued: 'shut down in 2025' }), mk('ok'), ...Array.from({ length: 10 }, (_, i) => mk(`f${i}`))];
  const out = paidAlternatives(app, apps).map((a) => a.slug);
  assert.equal(PAID_PICKS_MAX, 8);
  assert.deepEqual(out, ['ok', 'f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
});

test('same product: equal names without the edition words, or one website and first word', () => {
  const paid = (name, domain) => mk(name.toLowerCase(), { name, domain });
  const free = (name, url) => ({ name, url });
  const zoho = [paid('Zoho Books', 'zoho.com'), paid('Zoho CRM', 'zoho.com')];
  const yes = [
    [paid('Kumospace', 'kumospace.com'), free('Kumospace Free', 'https://www.kumospace.com/')],
    [paid('Cal.com Teams', 'cal.com'), free('Cal.com Free', 'https://cal.com/')],
    [paid('Excalidraw+', 'plus.excalidraw.com'), free('Excalidraw', 'https://excalidraw.com/')],
    [paid('SeaTable Cloud', 'seatable.io'), free('SeaTable Free', 'https://seatable.com/')],
    [paid('Discord Nitro', 'discord.com'), free('Discord Free', 'https://discord.com/')],
    [paid('Senja / Testimonial.to', 'senja.io'), free('Senja Free', 'https://senja.io')],
    [zoho[1], free('Zoho CRM Free', 'https://www.zoho.com/crm/free-crm.html')],
  ];
  const no = [
    [paid('DeleteMe', 'joindeleteme.com'), free('Permission Slip by DeleteMe', 'https://joindeleteme.com/permission-slip/')],
    [paid('Notion', 'notion.so'), free('Notion Calendar', 'https://calendar.notion.so/')],
    [paid('Wave', 'waveapps.com'), free('Wave Terminal', 'https://www.waveterm.dev/')],
    [paid('Core Team', 'a.com'), free('Pro Plus', 'https://b.com')],
    [zoho[0], free('Zoho Invoice', 'https://www.zoho.com/invoice/')],
  ];
  for (const [p, f] of yes) assert.equal(sameProduct(p, f, [p, ...zoho]), true, `${p.name} = ${f.name}`);
  for (const [p, f] of no) assert.equal(sameProduct(p, f, [p, ...zoho]), false, `${p.name} vs ${f.name}`);
});

test('a paid pick that is already a free pick is left out, and the next rival moves up', () => {
  const app = mk('me', { competitorSlugs: ['kumospace', 'teamflow'], alternatives: [{ name: 'Kumospace Free', url: 'https://www.kumospace.com/' }] });
  const apps = [app, mk('kumospace', { name: 'Kumospace', domain: 'kumospace.com' }), mk('teamflow', { name: 'Teamflow', domain: 'teamflow.com' })];
  assert.deepEqual(paidAlternatives(app, apps).map((a) => a.slug), ['teamflow']);
  const all = allApps();
  for (const page of appsWithAlternativesPage()) {
    for (const p of paidAlternatives(page, all)) {
      assert.ok(!page.alternatives.some((f) => sameProduct(p, f, all)), `${page.slug} -> ${p.slug}`);
    }
  }
});

test('price cell: the monthly price, or what is known without one', () => {
  assert.equal(paidPrice({ priceMonthly: 139 }), '$139/mo');
  assert.equal(paidPrice({ priceMonthly: 0.83 }), '$0.83/mo');
  assert.equal(paidPrice({ priceMonthly: 12.5 }), '$12.50/mo');
  assert.equal(paidPrice({ priceMonthly: null }), 'not confirmed');
  assert.equal(paidPrice({ priceMonthly: null, pricing: { unit: 'one-time', once: 9 } }), '$9 once');
});

test('real data: every pick is a listed rival, and no new pages appear', () => {
  const apps = allApps();
  const pages = appsWithAlternativesPage();
  assert.equal(pages.length, 465);
  const bySlug = new Map(apps.map((a) => [a.slug, a]));
  for (const a of pages) {
    const paid = paidAlternatives(a, apps);
    assert.ok(paid.length <= PAID_PICKS_MAX);
    assert.equal(new Set(paid.map((p) => p.slug)).size, paid.length, a.slug);
    const pool = a.competitorSlugs ? a.competitorSlugs : (a.relatedSlugs ?? []).filter((s) => bySlug.get(s)?.category === a.category);
    for (const p of paid) {
      assert.ok(pool.includes(p.slug), `${a.slug} -> ${p.slug} is not a listed rival`);
      assert.notEqual(typeof p.discontinued, 'string', `${a.slug} -> ${p.slug}`);
    }
    // Order kept.
    assert.deepEqual(paid.map((p) => p.slug), pool.filter((s) => paid.some((p) => p.slug === s)));
  }
  const moz = apps.find((a) => a.slug === 'moz-pro');
  assert.deepEqual(paidAlternatives(moz, apps).map((a) => a.slug), moz.competitorSlugs.slice(0, 8));
});

test('structured data: a paid pick is a plain list item for our page, no price', () => {
  assert.deepEqual(paidListItem({ slug: 'semrush', name: 'Semrush', priceMonthly: 139 }, 5), {
    '@type': 'ListItem',
    position: 5,
    name: 'Semrush',
    url: 'https://canivibecodeit.com/semrush',
  });
});

test('page: section under the free picks, plain label, honest FAQ', () => {
  const src = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(src, /paid alternatives · \{paid\.length\}/);
  assert.match(src, /order from the directory · nobody pays to be listed/);
  assert.match(src, /numberOfItems: n \+ paid\.length/);
  // The at-a-glance table holds the free picks only.
  assert.doesNotMatch(src, /paid · \$/);
  assert.doesNotMatch(src, /Product|Offer/);
  assert.doesNotMatch(src, /Every tool on this page is either open source or genuinely free/);
  assert.match(src, /Every tool in the free picks is either open source or genuinely free/);
  // The paid section comes after the free list.
  assert.ok(src.indexOf('class="alt-list"') < src.indexOf('paid alternatives ·'));
});

test('page copy claims "free" only for the free picks', () => {
  const src = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(src, /The free picks are curated, verified, and actually free\./);
  assert.doesNotMatch(src, /^\s*Curated, verified, and actually free\./m);
  assert.match(src, /any free pick saves \$/);
  // Plans with limits are listed: the page says so, and the card names the known ones.
  assert.doesNotMatch(src, /crippled/);
  assert.equal(src.match(/No trials\. Free plans can have limits; we name the ones we know\./g).length, 2);
  assert.match(readFileSync('src/components/AltCard.astro', 'utf8'), /\[freePlanLabel\(f\), f\.freePlan\]/);
  assert.doesNotMatch(src, /any pick above saves/);
});
