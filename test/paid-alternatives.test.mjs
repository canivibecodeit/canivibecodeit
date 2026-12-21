/* Paid alternatives on /<slug>/alternatives (lib/alt-page.js): which apps,
   in which order, from directory data only. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsWithAlternativesPage } from '../src/lib/apps.js';
import { PAID_PICKS_MAX, paidAlternatives, paidListItem } from '../src/lib/alt-page.js';

const mk = (slug, extra = {}) => ({ slug, name: slug, category: 'cat', subcategory: null, priceMonthly: 10, pagePriority: 3, ...extra });

test('order: competitors, related in the same category, subcategory, category', () => {
  const app = mk('me', { subcategory: 'Rank tracking', competitorSlugs: ['rival', 'other-cat'], relatedSlugs: ['rel', 'rel-far'] });
  const apps = [
    app,
    mk('cat-a', { pagePriority: 5 }),
    mk('cat-b', { pagePriority: 1 }),
    mk('sub', { subcategory: ' rank tracking ', category: 'elsewhere' }),
    mk('rel'),
    mk('rel-far', { category: 'elsewhere' }),
    mk('rival'),
    mk('other-cat', { category: 'elsewhere' }),
  ];
  const votes = (s) => ({ 'cat-b': 7 })[s] ?? 0;
  assert.deepEqual(
    paidAlternatives(app, apps, votes).map((a) => a.slug),
    // competitors as given (any category); related only in the same category;
    // then the subcategory; then the category by votes, then priority.
    ['rival', 'other-cat', 'rel', 'sub', 'cat-b', 'cat-a']
  );
});

test('skips: the app itself, duplicates, no price, discontinued; at most 8', () => {
  const app = mk('me', { competitorSlugs: ['me', 'free-one', 'dead', 'ok', 'missing'], relatedSlugs: ['ok'] });
  const apps = [
    app,
    mk('free-one', { priceMonthly: null }),
    mk('dead', { discontinued: 'shut down in 2025' }),
    mk('ok'),
    ...Array.from({ length: 12 }, (_, i) => mk(`fill-${String(i).padStart(2, '0')}`)),
  ];
  const out = paidAlternatives(app, apps).map((a) => a.slug);
  assert.equal(PAID_PICKS_MAX, 8);
  assert.equal(out.length, 8);
  assert.equal(out[0], 'ok');
  assert.equal(new Set(out).size, out.length);
  for (const s of ['me', 'free-one', 'dead', 'missing']) assert.ok(!out.includes(s), s);
  // Ties fall back to the name, so the order never depends on load order.
  assert.deepEqual(out.slice(1), ['fill-00', 'fill-01', 'fill-02', 'fill-03', 'fill-04', 'fill-05', 'fill-06']);
});

test('real data: every page gets priced, live, distinct picks, and no new pages appear', () => {
  const apps = allApps();
  const pages = appsWithAlternativesPage();
  assert.equal(pages.length, 431);
  let sixPlus = 0;
  for (const a of pages) {
    const paid = paidAlternatives(a, apps);
    assert.ok(paid.length <= PAID_PICKS_MAX);
    assert.equal(new Set(paid.map((p) => p.slug)).size, paid.length, a.slug);
    for (const p of paid) {
      assert.notEqual(p.slug, a.slug);
      assert.equal(typeof p.priceMonthly, 'number', `${a.slug} -> ${p.slug}`);
      assert.notEqual(typeof p.discontinued, 'string', `${a.slug} -> ${p.slug}`);
    }
    if (a.alternatives.length + paid.length >= 6) sixPlus++;
  }
  assert.ok(sixPlus >= 400, `pages with 6+ picks: ${sixPlus}`);
  const moz = apps.find((a) => a.slug === 'moz-pro');
  // Competitors with a price lead, then related apps with a price (an app
  // without a price, such as ubersuggest, is skipped).
  const priced = (s) => apps.find((a) => a.slug === s)?.priceMonthly != null;
  const lead = [...new Set([...(moz.competitorSlugs ?? []), ...moz.relatedSlugs])].filter(priced).slice(0, PAID_PICKS_MAX);
  assert.deepEqual(paidAlternatives(moz, apps).slice(0, lead.length).map((a) => a.slug), lead);
  assert.ok(!paidAlternatives(moz, apps).some((a) => a.slug === 'ubersuggest'));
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
  assert.doesNotMatch(src, /any pick above saves/);
});
