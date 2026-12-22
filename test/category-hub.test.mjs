/* Category pages that lead with free picks (lib/category-hub.js), the folded
   and the unlisted categories. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsByCategory, CATEGORIES, categoriesInUse, getApp, productSlug } from '../src/lib/apps.js';
import {
  allHubs, buildHub, categoryHub, checkedRange, factCount, freePlanText, FREE_PLANS_SINCE, GATE, hubProblems, hubSummary,
  hubText, hubTitle, isUnlistedCategory, LEFT_OUT_MAX, looseProducts, readerText, SMALL_CATEGORIES, staleParts,
} from '../src/lib/category-hub.js';
import { HUB_GROUPS } from '../src/lib/category-hub-groups.js';
import { PATH_REDIRECTS } from '../src/lib/path-redirects.js';

const DAY = 86_400_000;
// The newest check in the data: the rules are tested as of that day, so the
// suite does not start failing by the calendar alone.
const newest = Object.keys(HUB_GROUPS)
  .flatMap((c) => appsByCategory(c).flatMap((a) => (a.alternatives ?? []).map((x) => x.facts?.checkedOn)))
  .filter(Boolean)
  .sort()
  .at(-1);
const now = Date.parse(`${newest}T12:00:00Z`);
const hubs = allHubs({ now });

test('the groups file names real entries, each once, compared with an app of the same category', () => {
  for (const [cat, def] of Object.entries(HUB_GROUPS)) {
    assert.ok(CATEGORIES[cat], cat);
    assert.ok(def.groups.length <= GATE.maxGroups, `${cat}: at most ${GATE.maxGroups} groups`);
    assert.ok((def.leftOut ?? []).length <= LEFT_OUT_MAX, cat);
    const seen = new Set();
    for (const [name, vs] of def.groups.flatMap(([, list]) => list)) {
      const app = getApp(vs);
      assert.equal(app?.category, cat, `${cat}: ${vs}`);
      const alt = app.alternatives.find((a) => a.name === name);
      assert.ok(alt, `${cat}: ${vs} has no pick named ${name}`);
      const id = productSlug(alt.name, alt.url);
      assert.ok(!seen.has(id), `${cat}: ${name} is listed twice`);
      seen.add(id);
    }
    for (const [name, vs] of def.leftOut ?? []) {
      const r = getApp(vs)?.rejectedAlternatives?.find((x) => x.name === name);
      assert.ok(r, `${cat}: ${vs} did not turn down ${name}`);
      assert.ok(!seen.has(productSlug(r.name, r.url)), `${cat}: ${name} is a pick and left out`);
    }
  }
});

test('every hub passes its rules, with nothing dropped, on the day of the newest check', () => {
  for (const h of hubs) {
    assert.deepEqual(h.missing, [], h.cat);
    assert.deepEqual(hubProblems(h, hubs), [], h.cat);
    assert.ok(h.title.length <= 70, h.title);
    assert.doesNotMatch(h.title + h.description, /\bbest\b/i);
  }
});

test('counts in the title and the summary are the picks and apps shown', () => {
  for (const h of hubs) {
    const picks = h.sections.flatMap((g) => g.picks);
    const sold = appsByCategory(h.cat).filter((a) => !a.discontinued && !a.salesEndedOn);
    assert.equal(h.title, hubTitle(HUB_GROUPS[h.cat].noun, picks.length));
    const s = hubSummary(h);
    assert.ok(s.picks.startsWith(`${picks.length} free picks, ${picks.filter((p) => p.openSource).length} of them marked open source`), h.cat);
    assert.equal(s.paid, `all ${sold.length} paid apps`);
    const yes = sold.filter((a) => a.verdict === 'yes').length;
    assert.ok(s.rebuild.includes(yes ? `, ${yes} with a YES verdict` : ', none of them with a YES verdict'), h.cat);
    assert.equal(h.rebuild.length, yes);
  }
});

test('a pick prints the fields of the entry it is compared with', () => {
  const p = hubs.find((h) => h.cat === 'analytics').picks.find((x) => x.name === 'Umami');
  const f = getApp('plausible').alternatives.find((a) => a.name === 'Umami').facts;
  assert.equal(p.gap, f.gapVsPaid);
  assert.equal(p.install, f.install);
  assert.equal(p.checkedOn, f.checkedOn);
  assert.deepEqual(p.vs, { name: 'Plausible', href: '/plausible/alternatives' });
  assert.equal(p.page, '/alternative/umami');
  assert.ok(factCount(f) >= GATE.minFacts);
});

test('time alone never changes a title, an H1 or the picks', () => {
  for (const h of hubs) {
    const later = buildHub(h.cat, { now: now + 1000 * DAY });
    assert.equal(later.title, h.title);
    assert.equal(later.description, h.description);
    assert.deepEqual(hubSummary(later), hubSummary(h));
    assert.deepEqual(later.sections, h.sections, h.cat);
    assert.deepEqual(hubProblems(later, allHubs({ now: now + 1000 * DAY })), [], h.cat);
    // free plans and prices do go with age
    assert.deepEqual(later.freePlans, []);
    assert.ok(later.rebuild.every((r) => !r.price || r.price === 'varies'), h.cat);
  }
});

test('what is due for a new check is listed', () => {
  for (const h of hubs) assert.deepEqual(staleParts(h, undefined, now).picks, [], `${h.cat}: picks are fresh when they are listed`);
  const a = hubs.find((h) => h.cat === 'analytics');
  const late = staleParts(a, undefined, now + 1000 * DAY);
  assert.equal(late.picks.length, a.picks.length);
  assert.deepEqual(late.freePlans.sort(), a.freePlans.map((r) => r.name).sort());
});

test('a pick without a real check date is left out, and a hub without enough picks fails', () => {
  const h = buildHub('analytics', { now: Date.parse('2026-01-01') });
  assert.equal(h.picks.length, 0);
  assert.ok(hubProblems(h).some((p) => p.includes('picks with full facts')));
});

test('a hub that repeats another one, or has little of its own, fails', () => {
  const h = hubs[0];
  assert.ok(hubProblems(h, [{ ...h, cat: 'copy' }]).some((p) => p.includes('the same as another hub')));
  assert.ok(hubProblems(h, [{ ...h, cat: 'copy' }]).some((p) => p.includes('words of its own')));
});

test('a closed app is neither compared with nor counted', () => {
  const apps = allApps().map((a) => (a.slug === 'plausible' ? { ...a, discontinued: 'closed' } : a));
  const h = buildHub('analytics', { now, apps });
  assert.ok(!h.picks.some((p) => p.vs.name === 'Plausible'));
  assert.ok(!h.rebuild.some((r) => r.slug === 'plausible'));
});

test('free plans: a recent plan table with a $0 plan and its limits, nothing else', () => {
  const app = (pricing) => ({ name: 'X', pricing: { tiers: [{ name: 'Free', monthly: 0 }], tiersCheckedOn: '2026-12-21', freeTierCaps: '$0; 5 seats.', ...pricing } });
  const at = Date.parse('2026-12-22T12:00:00Z');
  assert.equal(freePlanText(app(), at), '5 seats');
  assert.equal(freePlanText(app({ tiersCheckedOn: '2026-11-30' }), at), null);
  assert.equal(freePlanText(app({ tiersCheckedOn: undefined }), at), null);
  assert.equal(freePlanText(app({ freeTierCaps: 'no free tier; 14-day trial' }), at), null);
  assert.equal(freePlanText(app({ tiers: [{ name: 'Pro', monthly: 9 }] }), at), null);
  assert.equal(freePlanText(app({ freeTierCaps: 'limits are not published on the page' }), at), null);
  assert.equal(freePlanText(app(), at + 200 * DAY), null);
  assert.equal(freePlanText({ ...app(), discontinued: 'closed' }, at), null);
  for (const h of hubs) for (const r of h.freePlans) assert.ok(r.checkedOn >= FREE_PLANS_SINCE, r.slug);
});

test('no remark about how a value was checked reaches the page', () => {
  assert.equal(readerText('price could not be verified'), false);
  assert.equal(readerText('syncs without conflicts'), true);
  for (const h of hubs) assert.ok(readerText(hubText(h)), h.cat);
});

test('section dates', () => {
  assert.equal(checkedRange([]), null);
  assert.equal(checkedRange(['2026-08-10', '2026-08-10']), '10 Aug 2026');
  assert.equal(checkedRange(['2026-08-14', '2026-08-10']), '10 to 14 Aug 2026');
  assert.equal(checkedRange(['2026-08-10', '2026-12-22', null]), '10 Aug to 22 Dec 2026');
  assert.equal(checkedRange(['2026-12-22', '2027-01-03']), '22 Dec 2026 to 3 Jan 2027');
  for (const h of hubs) for (const g of h.sections) assert.ok(g.checked, `${h.cat}: ${g.title}`);
});

test('folded categories are gone and point at a category in use', () => {
  const inUse = new Set(categoriesInUse().map((c) => c.slug));
  const folded = Object.entries(PATH_REDIRECTS).filter(([from]) => from.startsWith('/category/'));
  assert.equal(folded.length, 8);
  for (const [from, to] of folded) {
    assert.equal(CATEGORIES[from.slice('/category/'.length)], undefined, from);
    assert.ok(inUse.has(to.slice('/category/'.length)), to);
  }
  for (const c of categoriesInUse()) assert.ok(c.count > 2, `${c.slug} has ${c.count}`);
});

test('only the small categories are unlisted, and the page and the sitemap follow that', () => {
  for (const c of categoriesInUse()) assert.equal(isUnlistedCategory(c.slug), SMALL_CATEGORIES.has(c.slug) && !categoryHub(c.slug), c.slug);
  for (const c of SMALL_CATEGORIES) assert.ok(CATEGORIES[c], c);
  assert.match(readFileSync('src/pages/category/[cat].astro', 'utf8'), /noindex=\{isUnlistedCategory\(cat\) \? 'follow' : false\}/);
  assert.match(readFileSync('src/pages/sitemap.xml.js', 'utf8'), /\.filter\(\(c\) => !isUnlistedCategory\(c\.slug\)\)/);
  assert.match(readFileSync('src/layouts/Base.astro', 'utf8'), /!isPrivate && noindex === 'follow' \? 'noindex, follow' : 'noindex, nofollow'/);
});

test('free tools without a link from an alternatives page are linked from their category', () => {
  const loose = categoriesInUse().flatMap((c) => looseProducts(c.slug).map((p) => p.slug));
  assert.equal(new Set(loose).size, loose.length);
  for (const s of ['moodiary', 'matomo', 'inkscape', 'peergos', 'presenton', 'f5bot']) assert.ok(loose.includes(s), s);
  assert.ok(!loose.includes('umami'));
});
