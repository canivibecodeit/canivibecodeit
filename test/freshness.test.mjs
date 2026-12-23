/* Freshness (lib/freshness.js): dateModified and sitemap lastmod from the
   check dates in data/apps, never from the clock. Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { categoryHub, isUnlistedCategory, SMALL_CATEGORIES } from '../src/lib/category-hub.js';
import { alternativesLastChecked, appLastChecked, newestDay, webPageLd } from '../src/lib/freshness.js';

test('newestDay: real YYYY-MM-DD dates only, never after now, never now itself', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(newestDay(['2026-08-06', '2026-08-14', '2026-07-31'], now), '2026-08-14');
  assert.equal(newestDay(['2026-08', '2026-13-01', '2026-02-30', 'yesterday', null, undefined, 20260814], now), null);
  assert.equal(newestDay(['2026-08-06', '2027-01-01'], now), '2026-08-06');
  assert.equal(newestDay([], now), null);
});

test('app and alternatives dates come from the data, not the clock', () => {
  const late = Date.parse('2031-01-01T00:00:00Z');
  let dated = 0;
  for (const app of allApps()) {
    const d = appLastChecked(app);
    assert.equal(appLastChecked(app, late), d, `${app.slug}: same date whatever the clock says`);
    const fields = [app.pricing?.checkedOn, app.pricing?.tiersCheckedOn, app.pricing?.tiersPricesUpdatedOn, app.statusNote?.date, app.pageNote?.date, ...(app.alternatives ?? []).flatMap((a) => [a.checkedOn, a.facts?.checkedOn, a.facts?.licenseCheckedOn])];
    if (d) {
      dated++;
      assert.ok(fields.includes(d), `${app.slug}: ${d} is one of its check dates`);
      assert.ok(fields.filter((f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f)).every((f) => f <= d));
    }
    // The alternatives date is the newest check of an entry, its facts or its license.
    const old = (app.alternatives ?? []).flatMap((a) => [a.checkedOn, a.facts?.checkedOn, a.facts?.licenseCheckedOn]).filter(Boolean).sort().at(-1) ?? null;
    assert.equal(alternativesLastChecked(app), old, app.slug);
  }
  assert.equal(dated, allApps().length);
  const moz = getApp('moz-pro');
  assert.equal(appLastChecked(moz), '2026-12-23');
  assert.equal(alternativesLastChecked(moz), '2026-12-23');
  assert.equal(appLastChecked({ pricing: {}, alternatives: [] }), null);
  assert.deepEqual(webPageLd('https://canivibecodeit.com/x', null), []);
  assert.deepEqual(webPageLd('https://canivibecodeit.com/x', '2026-08-14'), [
    { '@context': 'https://schema.org', '@type': 'WebPage', url: 'https://canivibecodeit.com/x', dateModified: '2026-08-14' },
  ]);
});

test('sitemap: lastmod on app and alternatives URLs from the check dates only', async () => {
  const { GET } = await import('../src/pages/sitemap.xml.js');
  const xml = await (await GET()).text();
  const entries = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)].map((m) => [m[1], m[2]]);
  const map = new Map(entries);
  assert.equal(map.size, entries.length, 'no duplicate URLs');
  assert.equal(map.get('https://canivibecodeit.com/moz-pro'), '2026-12-23');
  assert.equal(map.get('https://canivibecodeit.com/moz-pro/alternatives'), '2026-12-23');
  for (const app of allApps()) {
    assert.equal(map.get(`https://canivibecodeit.com/${app.slug}`), appLastChecked(app) ?? undefined, app.slug);
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const [loc, d] of entries) {
    if (d) assert.ok(d <= today || loc.includes('/studies/'), `${loc}: ${d}`);
  }
  // category pages: the check date of the picks where they lead with picks,
  // no date on the plain lists, small categories not in the sitemap at all
  assert.equal(map.get('https://canivibecodeit.com/category/seo-marketing'), categoryHub('seo-marketing')?.lastChecked);
  assert.ok(map.has('https://canivibecodeit.com/category/design'));
  assert.equal(map.get('https://canivibecodeit.com/category/design'), undefined);
  for (const c of SMALL_CATEGORIES) assert.equal(map.has(`https://canivibecodeit.com/category/${c}`), !isUnlistedCategory(c), c);
  assert.ok(!map.has('https://canivibecodeit.com/category/uptime'));
  assert.equal(map.get('https://canivibecodeit.com/'), undefined);
});
