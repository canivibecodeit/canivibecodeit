/* The open dataset (lib/open-data.js, /data, /data/<file>). The first two
   tests are the lock on what leaves the building. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { allApps, getApp, isGone, isRepurposed, licenseKind, sortedAlternatives } from '../src/lib/apps.js';
import { newestDay } from '../src/lib/freshness.js';
import { costAnswer, isItFree, planPriceWord, priceText, tableDays } from '../src/lib/plan-facts.js';
import {
  FILES, FILE_NAMES, dataFile, dataset, datasetLd, freeTools, hasFreePlan, lastChecked, mainPrice, numbers,
  pageDescription, pageTitle, planPrices, statements, toCsv,
} from '../src/lib/open-data.js';
import { TIER_KINDS, READING_NOTES } from '../src/lib/validate-app.js';

/* The allow-list, written out a second time on purpose. Before adding a name
   here: is it meant for readers? Notes, confidence marks, and anything about
   sponsors, votes or visitors never are. */
const ALLOWED = {
  apps: ['slug', 'name', 'page', 'website', 'category', 'verdict', 'verdict_reason', 'product_status', 'price_usd_month', 'price_usd_once', 'price_plan', 'price_unit', 'price_billing', 'price_terms', 'price_note', 'price_from_article', 'price_status', 'original_currency', 'original_price_month', 'original_price_once', 'price_checked_on', 'price_source', 'free_plan', 'free_plan_limits', 'free_picks', 'open_source_picks'],
  plans: ['app', 'app_name', 'plan', 'kind', 'price_usd_month', 'price_usd_month_billed_yearly', 'price_usd_once', 'priced_per', 'price_terms', 'price_note', 'price_from_article', 'limits', 'price_status', 'original_currency', 'original_price_month', 'original_price_month_billed_yearly', 'original_price_once', 'checked_on', 'price_updated_on', 'source'],
  picks: ['app', 'app_name', 'pick', 'pick_url', 'type', 'license', 'repository', 'platforms', 'hosting', 'runs', 'what_it_lacks', 'closes_on', 'checked_on'],
};
const JSON_HEAD = ['name', 'source', 'license', 'license_url', 'newest_check', 'rows', 'data'];

const text = (name) => dataFile(name).body.toString('utf8').replace(/^\uFEFF/, '');
const parseCsv = (s) => {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\r' && s[i + 1] === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); i++; }
    else cell += c;
  }
  rows.pop();
  return rows;
};

test('a download has the allowed fields and no other', () => {
  assert.deepEqual(Object.keys(FILES), Object.keys(ALLOWED));
  assert.deepEqual(FILE_NAMES, ['apps.csv', 'apps.json', 'plans.csv', 'plans.json', 'picks.csv', 'picks.json']);
  for (const [key, allowed] of Object.entries(ALLOWED)) {
    assert.deepEqual(Object.keys(FILES[key].columns), allowed, key);
    const json = JSON.parse(text(`${key}.json`));
    assert.deepEqual(Object.keys(json), JSON_HEAD, key);
    for (const row of json.data) assert.deepEqual(Object.keys(row), allowed, key);
    assert.deepEqual(parseCsv(text(`${key}.csv`))[0], allowed, key);
  }
  assert.equal(dataFile('sponsors.json'), null);
  assert.equal(dataFile('../package.json'), null);
});

test('nothing an editor wrote for editors is in a download', () => {
  // Every field that is not for readers, filled with a mark, on an app that has them all.
  const SECRET = 'NOT-FOR-READERS';
  const app = structuredClone(getApp('n8n-cloud'));
  Object.assign(app, { notes: SECRET, verdictConfidence: SECRET, moatNotes: SECRET, votes: SECRET, sponsor: { name: SECRET }, prompt: SECRET, pagePriority: SECRET });
  Object.assign(app.pricing, { notes: SECRET, confidence: SECRET, basis: SECRET, hiddenCosts: SECRET, extra: SECRET });
  for (const t of app.pricing.tiers) Object.assign(t, { notes: SECRET, extra: SECRET });
  for (const a of app.alternatives) Object.assign(a, { notes: SECRET, extra: SECRET, facts: { ...a.facts, notes: SECRET } });
  for (const [key, f] of Object.entries(FILES)) {
    const rows = f.rows([app]);
    assert.ok(rows.length > 0, key);
    assert.ok(!JSON.stringify(rows).includes(SECRET), key);
  }
  // And with the real data: no note turns up, unless a public field says the same.
  const { apps, plans, picks } = dataset();
  const said = new Map(allApps().map((a) => [a.slug, []]));
  for (const r of apps) said.get(r.slug).push(...Object.values(r));
  for (const r of [...plans, ...picks]) said.get(r.app).push(...Object.values(r));
  let looked = 0;
  for (const a of allApps()) {
    const p = a.pricing;
    const open = [a.verdictSummary, p.freeTierCaps, ...(p.tiers ?? []).map((t) => t.limits), ...a.alternatives.map((x) => x.facts?.gapVsPaid)].filter(Boolean).join('\n');
    const out = said.get(a.slug).filter((v) => typeof v === 'string').join('\n');
    for (const note of [a.notes, p.notes, ...(p.tiers ?? []).map((t) => t.notes)]) {
      if (typeof note !== 'string' || note.length < 20 || open.includes(note)) continue;
      looked++;
      assert.ok(!out.includes(note), `${a.slug}: ${note}`);
    }
  }
  assert.ok(looked > 1000);
});

test('CSV and JSON hold the same rows, and no cell runs as a formula', () => {
  for (const key of Object.keys(FILES)) {
    const json = JSON.parse(text(`${key}.json`));
    const [head, ...rows] = parseCsv(text(`${key}.csv`));
    assert.equal(rows.length, json.rows);
    assert.equal(json.rows, json.data.length);
    rows.forEach((cells, i) => {
      assert.equal(cells.length, head.length);
      head.forEach((h, j) => {
        const v = json.data[i][h];
        assert.equal(cells[j], v == null ? '' : Array.isArray(v) ? v.join('; ') : String(v), `${key} ${i} ${h}`);
        assert.doesNotMatch(cells[j], /^[=+\-@\t]/, `${key} ${i} ${h}`);
      });
    });
    for (const ext of ['csv', 'json']) {
      const f = dataFile(`${key}.${ext}`);
      assert.ok(gunzipSync(f.gzip).equals(f.body));
      assert.equal(dataFile(`${key}.${ext}`), f, 'built once');
    }
  }
  // A spreadsheet reads € and é right only with the UTF-8 mark; JSON has none.
  for (const name of FILE_NAMES) assert.equal(dataFile(name).body.toString('utf8').startsWith('\uFEFF'), name.endsWith('.csv'), name);
  assert.equal(toCsv([{ a: '=1+1', b: 'x, "y"\nz', c: -5 }], ['a', 'b', 'c']), 'a,b,c\r\n\'=1+1,"x, ""y""\nz",-5\r\n');
});

test('every price row has its check date, and a closed product is marked', () => {
  const { apps, plans, picks } = dataset();
  for (const r of [...apps.map((x) => x.price_checked_on), ...plans.map((x) => x.checked_on), ...picks.map((x) => x.checked_on)]) assert.match(r, /^20\d\d-\d\d-\d\d$/);
  for (const r of apps) {
    const a = getApp(r.slug);
    const dead = isGone(a) || isRepurposed(a);
    if (r.price_usd_month != null) assert.equal(r.price_status === 'last seen', dead, r.slug);
    if (dead) assert.equal(r.free_plan, 'unknown', r.slug);
    assert.ok(['yes', 'no', 'unknown'].includes(r.free_plan), r.slug);
  }
  for (const [app, plan] of [['getwaitlist', 'Legacy Free'], ['google-one', 'Upgrade-only 10 TB'], ['drafts-pro', 'Drafts Pro Patron']]) {
    assert.equal(plans.find((r) => r.app === app && r.plan === plan)?.price_status, 'existing customers only', app);
  }
  // The page of a product that is gone or was replaced has no plan table.
  assert.ok(allApps().some((a) => (isGone(a) || isRepurposed(a)) && a.pricing.tiers));
  for (const r of plans) assert.ok(!isGone(getApp(r.app)) && !isRepurposed(getApp(r.app)) && r.price_status !== 'last seen', r.app);
});

test('the day of a price and the free plan are the ones the page gives', () => {
  let days = 0;
  let answers = 0;
  for (const r of dataset().apps) {
    const app = getApp(r.slug);
    if (isGone(app) || isRepurposed(app)) continue;
    const onPage = [...costAnswer(app).matchAll(/checked (20\d\d-\d\d-\d\d)/g)].map((m) => m[1]);
    if ((r.price_usd_month != null || r.price_usd_once != null) && onPage.length) {
      days++;
      assert.ok(onPage.includes(r.price_checked_on), `${r.slug}: ${r.price_checked_on}, on the page ${onPage}`);
    }
    const said = isItFree(app);
    if (!said || said.startsWith('In part')) continue;
    answers++;
    assert.equal(r.free_plan, said.startsWith('Yes') || /but there is also a free one/.test(said) ? 'yes' : 'no', `${r.slug}: ${said}`);
  }
  // A note the page leaves out (AirHelp's) is left out of the file.
  for (const r of dataset().apps) if (r.price_note) assert.ok(`${costAnswer(getApp(r.slug))} ${isItFree(getApp(r.slug))}`.includes(r.price_note), r.slug);
  assert.ok(days > 800 && answers > 250, `${days} ${answers}`);
  // The plan table is older than the entry: the license price is the table's, so its day and page are too.
  const sold = getApp('things-3').pricing;
  const row = dataset().apps.find((r) => r.slug === 'things-3');
  if (sold.tiersCheckedOn < sold.checkedOn) assert.deepEqual([row.price_checked_on, row.price_source], [sold.tiersCheckedOn, sold.tiersSources[0]]);
});

test('a plan price read after its table has its own day, the one under the table on the page', () => {
  const { plans } = dataset();
  const seen = new Set();
  for (const r of plans) {
    const { pricing } = getApp(r.app);
    const tier = pricing.tiers.find((t) => t.name === r.plan);
    assert.equal(r.price_updated_on, tier.updatedPrices ? pricing.tiersPricesUpdatedOn : null, `${r.app}: ${r.plan}`);
    if (!r.price_updated_on) continue;
    seen.add(r.app);
    assert.ok(r.price_updated_on > r.checked_on, r.app);
    assert.ok(tableDays(getApp(r.app), 'verified').endsWith(`${r.checked_on} · latest price update ${r.price_updated_on}`), r.app);
  }
  // Every table with such a line has a row that carries the day.
  assert.deepEqual([...seen].sort(), allApps().filter((a) => a.pricing.tiersPricesUpdatedOn && !isGone(a) && !isRepurposed(a)).map((a) => a.slug).sort());
  assert.ok(seen.size > 0);
});

test('a plan paid by use or with a paid plan never stands at $0', () => {
  const { plans } = dataset();
  const row = (app, plan) => plans.find((r) => r.app === app && r.plan === plan);
  const rows = [['paddle', 'Pay-as-you-go'], ['buy-me-a-coffee', 'Creator account'], ['gumroad', 'Creator account'], ['lemon-squeezy', 'Ecommerce'], ['patreon', 'Standard'], ['whop', 'Standard Pricing'], ['ko-fi', 'Contributor'], ['warp', 'Factories Start'], ['github-copilot', 'Copilot access']];
  for (const [app, plan] of rows) {
    const r = row(app, plan);
    assert.deepEqual([r.kind, r.price_usd_month, r.price_usd_month_billed_yearly, r.price_terms], ['usage', null, null, 'billed by use'], app);
    assert.match(r.limits, /^\$?\d/, `${app}: the fee stands first`);
  }
  for (const [app, plan] of [['gitlab-duo', 'Duo Core'], ['iconik', 'Collaborator user']]) {
    const r = row(app, plan);
    assert.deepEqual([r.price_usd_month, r.price_usd_month_billed_yearly, r.price_terms], [null, null, 'included with a paid plan'], app);
    assert.equal(planPriceWord(getApp(app).pricing.tiers.find((t) => t.name === plan)), 'included with a paid plan');
  }
  assert.ok(plans.every((r) => r.kind !== 'usage' || r.price_usd_month !== 0));
});

test('a converted price carries the vendor’s own amount, or is left out', () => {
  const at = { slug: 'x', pricing: { tiers: [] } };
  const tier = (over) => ({ name: 'Pro', monthly: 25.66, annualPerMonth: null, per: 'user', limits: null, notes: null, ...over });
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ annualPerMonth: 21.38, limits: '€24 a month, or €20 billed yearly; 1 user' })), { month: 25.66, yearly: 21.38, currency: 'EUR', own: [24, 20] });
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'GBP' } }, tier({ annualPerMonth: 21.38, limits: '£33 a month, or £2,990 a year' })).own, [33, 249.17]);
  // The amount before "billed yearly" is a month's or the whole year's.
  const yearly = (convertedFrom, annualPerMonth, limits) => planPrices({ ...at, pricing: { convertedFrom } }, tier({ monthly: null, annualPerMonth, limits })).own;
  assert.deepEqual(yearly('EUR', 7.22, '€81 billed yearly; 1 user'), [null, 6.75]);
  assert.deepEqual(yearly('EUR', 31, '€29 a month, billed yearly; 3 admins'), [null, 29]);
  assert.deepEqual(yearly('EUR', 21.38, '€20 a month billed yearly in Europe; 25 GB'), [null, 20]);
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ monthly: 5.34, annualPerMonth: 5.34, limits: '€5 a month, for any length of time' })).own, [5, 5]);
  assert.deepEqual(yearly('SGD', 57.51, 'S$898 billed yearly, for revenue up to S$30,000 a year'), [null, 74.83]);
  // Lei stand after the amount, and one dollar is almost five of them.
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'RON' } }, tier({ monthly: 19.79, annualPerMonth: 14.98, limits: '99 lei per pupil a month, or 899 lei a year; the first 3 pupils are free' })).own, [99, 74.92]);
  assert.deepEqual(yearly('RON', 11.97, '59.90 lei a month billed yearly'), [null, 59.9]);
  assert.deepEqual(yearly('RON', 11.97, '59.90 lei billed yearly'), [null, 59.9]);
  assert.deepEqual(yearly('RON', 11.97, '718.80 lei billed yearly'), [null, 59.9]);
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ limits: '1 user' })), { month: null, yearly: null, currency: null, own: [null, null] });
  assert.equal(planPrices(at, tier({ notes: 'Published in EUR; converted at the ECB rate.' })).month, null);
  assert.equal(planPrices(at, tier({ notes: 'Annual price converted to a monthly equivalent.' })).month, 25.66);
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ vendorPrice: { monthly: 24 } })).own, [24, null]);
  assert.equal(mainPrice({ slug: 'x', priceMonthly: 11, pricing: { notes: 'Approximate USD equivalent.' } }).price, null);
  assert.deepEqual(mainPrice({ slug: 'x', priceMonthly: 17.57, pricing: { native: '79,90 RON' } }), { price: 17.57, once: null, plan: null, billing: null, currency: 'RON', own: 79.9, terms: null });
  assert.equal(mainPrice({ slug: 'x', priceMonthly: 57.51, pricing: { native: '898 SGD per year' } }).own, 74.83);
  // Paid once: the same rule.
  const once = (limits) => FILES.plans.rows([{ slug: 'x', name: 'X', pricing: { convertedFrom: 'EUR', tiers: [tier({ monthly: null, once: 73.76, limits })] } }])[0];
  assert.deepEqual([once('€69 once, about $73.76').price_usd_once, once('€69 once').original_price_once, once('€69 once').original_currency], [73.76, 69, 'EUR']);
  assert.deepEqual([once('lifetime updates').price_usd_once, once('lifetime updates').original_currency], [null, null]);
  // A main price goes when its plan row went.
  assert.equal(mainPrice({ slug: 'x', priceMonthly: 25.66, pricing: { plan: 'Pro', tiers: [tier({ notes: 'Published in EUR; converted at the ECB rate.' })] } }).price, null);
  // An amount from vendor-prices.json counts only next to the price it belongs to.
  const amie = structuredClone(getApp('amie'));
  const pro = amie.pricing.tiers.find((t) => t.name === 'Pro');
  Object.assign(pro, { monthly: 30, notes: null });
  assert.deepEqual(planPrices(amie, pro).own, [null, null]);

  // The amounts of one vendor all follow one exchange rate, so none is misread.
  const { plans } = dataset();
  const rates = new Map();
  for (const r of plans) {
    for (const [usd, own] of [[r.price_usd_once, r.original_price_once], [r.price_usd_month, r.original_price_month], [r.price_usd_month_billed_yearly, r.original_price_month_billed_yearly]]) {
      if (own == null) continue;
      assert.ok(usd > 0 && r.original_currency, `${r.app} ${r.plan}`);
      rates.set(r.app, [...(rates.get(r.app) ?? []), usd / own]);
    }
  }
  assert.ok(rates.size > 30);
  // The dollar amounts of these three are the vendor's own estimates, in whole dollars.
  const WHOLE = ['weglot', 'llm-pulse', 'supernotes'];
  for (const [app, list] of rates) assert.ok(Math.max(...list) / Math.min(...list) < (WHOLE.includes(app) ? 1.04 : 1.01), `${app}: ${list}`);
});

test('a price from an article says so, with the article as its source, and is never called the vendor’s', () => {
  const { apps, plans } = dataset();
  const from = apps.filter((r) => r.price_from_article);
  for (const r of from) {
    assert.match(r.price_note, /^Price as reported by .+ in [A-Z][a-z]+ 20\d\d\.$/, r.slug);
    assert.ok(!new URL(r.price_source).hostname.endsWith(r.website.replace(/^www\./, '')), `${r.slug}: ${r.price_source}`);
    assert.ok(r.price_checked_on, r.slug);
    // The plans of such an app rest on the same page, or the flag would be wrong for them.
    for (const p of plans.filter((x) => x.app === r.slug)) assert.deepEqual([p.price_from_article, p.price_note, p.source], [true, r.price_note, r.price_source], `${p.app} ${p.plan}`);
  }
  const flagged = new Set(from.map((r) => r.slug));
  for (const p of plans) assert.equal(p.price_from_article, flagged.has(p.app), p.app);
  // The other notes of the site stand in the apps file only.
  assert.equal(apps.find((r) => r.slug === 'ticktick').price_note, getApp('ticktick').pricing.priceNote);
  assert.ok(plans.filter((p) => !p.price_from_article).every((p) => p.price_note === null));
  assert.equal(numbers().fromArticle, from.length);
  // No price that the site can confirm: the row is empty and says so.
  const open = apps.filter((r) => r.price_status === 'not confirmed');
  assert.equal(numbers().notConfirmed, open.length);
  for (const r of open) assert.deepEqual([r.price_usd_month, r.price_usd_once, priceText(getApp(r.slug))], [null, null, 'not confirmed'], r.slug);
  // "with the source and date of each price"
  for (const r of apps) if (r.price_usd_month != null || r.price_usd_once != null) assert.ok(r.price_source && r.price_checked_on, r.slug);
  assert.ok(plans.every((r) => r.source && r.checked_on));
  // Nothing on the page or in the head claims that every price was read on the vendor's page.
  for (const t of [pageDescription(), datasetLd().description, ...Object.values(FILES).flatMap((f) => Object.values(f.columns))]) assert.doesNotMatch(t, /\b(?:each|every|all) (?:row|price)s?\b[^.]*\b(?:checked|vendor)/i, t);
});

test('the main price says how it is billed, as its plan row does', () => {
  const app = (priceMonthly, tiers, pricing = {}) => ({ slug: 'x', priceMonthly, pricing: { ...pricing, tiers: tiers.map(([name, monthly, annualPerMonth]) => ({ name, monthly, annualPerMonth, limits: null, notes: null })) } });
  const said = (a) => { const { price, once, plan, billing } = mainPrice(a); return [price, once, plan, billing]; };
  assert.deepEqual(said(app(12, [['Pro', 15, 12]], { plan: 'Pro', basis: 'monthly per seat' })), [12, null, 'Pro', 'yearly']);
  assert.deepEqual(said(app(9, [['Solo', 9, 8], ['Team', null, 9]], { plan: 'Team' })), [9, null, 'Team', 'yearly']);
  assert.deepEqual(said(app(9, [['Small add-ons', 9, null]], { plan: 'Basic', basis: 'monthly' })), [9, null, 'Basic', 'monthly']);
  assert.deepEqual(said(app(7, [], { basis: 'monthly; a one-time unlock is also offered' })), [7, null, null, 'monthly']);
  assert.deepEqual(said(app(18, [], { plan: '30-day pass', unit: 'one-time' })), [null, 18, '30-day pass', 'once']);
  // The plan the entry names, else the cheapest license.
  const license = (name, once) => ({ name, monthly: null, annualPerMonth: null, once, per: 'flat', limits: null, notes: null });
  const sold = (pricing) => said({ slug: 'x', priceMonthly: null, pricing: { unit: 'one-time', ...pricing } });
  assert.deepEqual(sold({ plan: 'Team', tiers: [license('Solo', 20), license('Team', 90)] }), [null, 90, 'Team', 'once']);
  assert.deepEqual(sold({ tiers: [license('Team', 90), license('Solo', 20)] }), [null, 20, 'Solo', 'once']);
  assert.deepEqual(sold({ plan: 'App', once: 49 }), [null, 49, 'App', 'once']);
  // The two files agree.
  const { apps, plans } = dataset();
  let compared = 0;
  for (const r of apps) {
    const row = plans.find((p) => p.app === r.slug && p.plan === r.price_plan);
    if (r.price_usd_once != null && row) assert.equal(row.price_usd_once, r.price_usd_once, r.slug);
    if (r.price_usd_month == null || !row) continue;
    const key = r.price_billing === 'yearly' ? 'price_usd_month_billed_yearly' : 'price_usd_month';
    if (![row.price_usd_month, row.price_usd_month_billed_yearly].includes(r.price_usd_month)) continue;
    compared++;
    assert.equal(row[key], r.price_usd_month, r.slug);
    assert.notEqual(row.kind, 'add-on', r.slug);
  }
  assert.ok(compared > 600, String(compared));
});

test('a row says what a reader has to know with its price', () => {
  const [seats, usage, steps, plain, named] = FILES.plans.rows([{ slug: 'x', name: 'X', pricing: { tiers: [
    { name: 'Team', monthly: 10, annualPerMonth: null, per: 'user', minSeats: 3, promo: 'promotional price' },
    { name: 'Growth', monthly: 0, annualPerMonth: null, per: 'flat', kind: 'usage', rate: '$1 per credit' },
    { name: 'Standard', monthly: 9.7, annualPerMonth: null, per: 'user', yearlyTotal: { price: 950, upTo: 10 }, unit: null },
    { name: 'Student', monthly: 5, annualPerMonth: 4, per: 'user', unit: 'device' },
    { name: 'Pay as you go', monthly: 0, annualPerMonth: 0, per: 'flat' },
  ] } }]);
  assert.deepEqual([seats.kind, seats.price_terms], ['plan', 'at least 3 seats; promotional price']);
  // "$0" on a plan billed by use would read as free.
  assert.deepEqual([usage.kind, usage.price_usd_month, usage.price_terms], ['usage', null, '$1 per credit; billed by use']);
  assert.deepEqual([named.kind, named.price_usd_month, named.price_usd_month_billed_yearly, named.price_terms], ['usage', null, null, 'billed by use']);
  assert.deepEqual([steps.priced_per, steps.price_terms], ['flat', '$950 a year for 1 to 10 users']);
  assert.deepEqual([plain.kind, plain.priced_per, plain.price_terms], ['restricted', 'device', null]);
  for (const r of dataset().plans) assert.ok(TIER_KINDS.includes(r.kind), r.app);
});

test('free picks are the ones the site lists', () => {
  const { apps, picks } = dataset();
  for (const r of apps) {
    const listed = sortedAlternatives(getApp(r.slug));
    assert.equal(r.free_picks, listed.length, r.slug);
    assert.deepEqual(picks.filter((p) => p.app === r.slug).map((p) => p.pick).sort(), listed.map((a) => a.name).sort(), r.slug);
  }
  assert.ok(!picks.some((p) => p.app === 'canva' && p.pick === 'Canva Free'), 'an app’s own free plan is no pick for it');
  for (const p of picks) if (p.type === 'open-source') assert.notEqual(licenseKind(p.license), 'closed', `${p.app} ${p.pick}`);
});

/* limits and free_plan_limits are the vendor's terms. How we read the page is
   no limit of a plan. The entry has to change, on the site as well, so nothing
   is filtered here. */
test('no plan limit talks about how we read the page', () => {
  const { apps, plans } = dataset();
  const found = [
    ...apps.filter((r) => READING_NOTES.test(r.free_plan_limits ?? '')).map((r) => `${r.slug} (free plan): ${r.free_plan_limits}`),
    ...plans.filter((r) => READING_NOTES.test(r.limits ?? '')).map((r) => `${r.app}, ${r.plan}: ${r.limits}`),
  ];
  assert.equal(found.length, 0, `${found.length} texts to rewrite in data/apps:\n${found.join('\n')}`);
});

test('a free tool under two names counts once', () => {
  const pick = (app, name, url, repository = null, type = 'free') => ({ app, pick: name, pick_url: url, repository, type });
  const tools = freeTools([
    pick('a', 'Tool', 'https://tool.example/'), pick('b', 'Tool Free', 'https://tool.example/free'), pick('b', 'Tool', 'https://tool.example/'),
    pick('a', 'Suite Files', 'https://suite.example/files', 'https://github.com/suite/server', 'open-source'), pick('c', 'Suite', 'https://suite.example', 'https://github.com/suite/server/', 'open-source'),
    pick('a', 'Suite Talk', 'https://suite.example/talk', 'https://github.com/suite/talk', 'open-source'),
  ]);
  assert.deepEqual(tools.map((t) => [t.name, t.apps, t.open]), [['Suite Files', 2, true], ['Tool', 2, false], ['Suite Talk', 1, true]]);
  const real = freeTools(dataset().picks);
  const of = (name) => real.filter((t) => t.names.includes(name));
  for (const [x, y] of [['Activepieces', 'Activepieces Community Edition'], ['Lumi', 'Lumi H5P Desktop Editor'], ['Baserow', 'Baserow Free']]) {
    assert.deepEqual(of(x), of(y), x);
    assert.equal(of(x).length, 1, x);
  }
  assert.equal(new Set([...of('OnyX'), ...of('Onyx')]).size, 2);
});

test('free plan: yes, no, or unknown when the entry is not clear', () => {
  const app = (caps, tiers, more = {}) => ({ pricing: { freeTierCaps: caps, tiers: tiers?.map(([name, monthly, notes = null]) => ({ name, monthly, limits: null, notes })) }, ...more });
  assert.equal(hasFreePlan(app('3 projects', [['Free', 0], ['Pro', 10]])), 'yes');
  assert.equal(hasFreePlan(app('no free tier; 14-day trial', [['Pro', 10]])), 'no');
  assert.equal(hasFreePlan(app('no free version; 7-day trial', [['Pro', 10]])), 'no');
  assert.equal(hasFreePlan(app('no free Sync tier; the app itself is free', [['App', 0, 'Not the paid Sync service.']])), 'unknown');
  assert.equal(hasFreePlan(app('20 captures', [['Free trial', 0]])), 'unknown');
  assert.equal(hasFreePlan(app('100 credits, once', [['Free signup', 0]])), 'unknown');
  assert.equal(hasFreePlan(app('3 projects', [['Free', 0]], { discontinued: 'shut down.' })), 'unknown');
  assert.equal(hasFreePlan(app('3 projects', [['Free', 0]], { salesEndedOn: '2026-05-31' })), 'unknown');
  assert.equal(hasFreePlan({ pricing: { freeTier: 'No free plan; 7-day trial, card required.' } }), 'no');
  assert.equal(hasFreePlan({ pricing: { freeTier: 'The free plan has 1 workspace.' } }), 'yes');
  assert.equal(hasFreePlan({ pricing: { notes: 'has a free plan' } }), 'unknown');
  assert.equal(hasFreePlan({}), 'unknown');
  for (const [slug, answer] of [['todoist', 'yes'], ['n8n-cloud', 'no'], ['socialfetch', 'no'], ['splitwise', 'yes'], ['spotify-premium', 'yes'], ['freeagent', 'unknown'], ['macrofactor', 'no'], ['webstudio-cloud', 'yes']]) assert.equal(hasFreePlan(getApp(slug)), answer, slug);
});

test('the numbers on the page can be counted again from the files', () => {
  const d = numbers();
  const apps = JSON.parse(text('apps.json')).data;
  const plans = JSON.parse(text('plans.json')).data;
  assert.equal(d.apps, allApps().length);
  assert.equal(d.verdicts.yes + d.verdicts.kinda + d.verdicts.no, d.apps);
  assert.equal(d.free.yes + d.free.no + d.free.unknown, d.apps);
  assert.equal(d.withOpenSource, apps.filter((r) => r.open_source_picks > 0).length);
  const off = plans.filter((r) => r.kind === 'plan' && r.price_usd_month > 0 && r.price_usd_month_billed_yearly > 0).map((r) => 1 - r.price_usd_month_billed_yearly / r.price_usd_month).sort((a, b) => a - b);
  assert.equal(d.yearly.plans, off.length);
  assert.equal(d.yearly.off, Math.round(off[Math.floor(off.length / 2)] * 100));
  for (const [key, total] of [['prices', apps.filter((r) => r.price_usd_month != null || r.price_usd_once != null).length], ['plans', d.withPlans], ['picks', d.picks]]) assert.equal(d.months.reduce((s, m) => s + m[key], 0), total, key);
  const ids = statements().map((s) => s.id);
  assert.deepEqual(ids, ['verdicts', 'open-source', 'free-plan', 'yearly-billing', 'free-tools'], 'anchors are cited elsewhere: add, never rename');
  for (const s of statements()) {
    assert.doesNotMatch(s.claim + s.how, /undefined|null|NaN|—|, not |\bbest\b/, s.id);
    assert.match(s.claim, /\d.*[.]$/);
  }
});

test('a download is asked for again each time, and a browser that has it gets a 304', async () => {
  const { GET } = await import('../src/pages/data/[file].js');
  const get = (file, ip, headers = {}) => GET({ params: { file }, request: new Request(`http://localhost/data/${file}`, { headers: { 'x-forwarded-for': ip, ...headers } }), clientAddress: ip });
  const secret = process.env.ORIGIN_VERIFY_SECRET;
  delete process.env.ORIGIN_VERIFY_SECRET;
  try {
    for (const name of FILE_NAMES) {
      const first = get(name, '192.0.2.1');
      assert.equal(first.status, 200, name);
      assert.equal(first.headers.get('cache-control'), 'private, no-cache', name);
      const etag = first.headers.get('etag');
      assert.match(etag, /^W\/"[\w-]{20}"$/, name);
      const again = get(name, '192.0.2.1', { 'if-none-match': etag });
      assert.deepEqual([again.status, again.headers.get('cache-control'), again.headers.get('etag'), await again.text()], [304, 'private, no-cache', etag, ''], name);
      assert.equal(get(name, '192.0.2.1', { 'if-none-match': 'W/"an-older-file"' }).status, 200, name);
    }
    // 60 downloads in five minutes, repeated ones counted; then a pause, for this address only.
    const etag = get('picks.json', '192.0.2.2').headers.get('etag');
    for (let i = 1; i < 60; i++) assert.equal(get('picks.json', '192.0.2.2', { 'if-none-match': etag }).status, 304);
    const stop = get('picks.json', '192.0.2.2');
    assert.deepEqual([stop.status, stop.headers.get('cache-control')], [429, 'no-store']);
    assert.ok(Number(stop.headers.get('retry-after')) > 0);
    assert.equal(get('picks.json', '192.0.2.3').status, 200);
  } finally {
    if (secret !== undefined) process.env.ORIGIN_VERIFY_SECRET = secret;
  }
});

test('title, description and structured data', () => {
  assert.ok(pageTitle().length <= 65, pageTitle());
  assert.ok(pageDescription().length <= 160, pageDescription());
  assert.doesNotMatch(pageTitle() + pageDescription(), /\b(?:best|top|largest|biggest|only|ultimate)\b|—/i);
  const ld = datasetLd();
  assert.equal(ld.dateModified, lastChecked());
  assert.equal(lastChecked(), newestDay(allApps().flatMap((a) => [a.pricing.checkedOn, a.pricing.tiersCheckedOn, a.pricing.tiersPricesUpdatedOn, a.statusNote?.date, ...a.alternatives.flatMap((x) => [x.checkedOn, x.facts?.checkedOn])])));
  assert.ok(ld.description.length >= 50 && ld.description.length <= 5000);
  assert.deepEqual(ld.distribution.map((x) => x.contentUrl), FILE_NAMES.map((f) => `https://canivibecodeit.com/data/${f}`));
  assert.ok(ld.distribution.every((x) => ['text/csv', 'application/json'].includes(x.encodingFormat)));
});

test('the page types no number, and the site links to it', () => {
  const page = readFileSync('src/pages/data.astro', 'utf8').split('<style>')[0].split('<main')[1];
  assert.equal(page.match(/<h1[\s>]/g).length, 1);
  assert.doesNotMatch(page.replace(/style="[^"]*"/g, '').replace(/<\/?h\d/g, ''), /\d{2,}|%|\$\d|—/);
  // Nobody has tested the verdicts by building, so no number may sound like a test result.
  assert.match(page, /The verdict is our judgment[^<]* It is not a test result\.</);
  assert.doesNotMatch(page + JSON.stringify(statements()) + JSON.stringify(Object.values(FILES).map((f) => f.columns)), /one.shot|single prompt/i);
  assert.match(page, /download data-astro-prefetch="false"/, 'the mouse over a link must not load the file');
  assert.ok(!allApps().some((a) => a.slug === 'data'), 'the address is taken');
  for (const f of ['src/layouts/Base.astro', 'src/pages/stats.astro', 'src/pages/terms.astro']) assert.match(readFileSync(f, 'utf8'), /'\/data'|"\/data"/, f);
  assert.match(readFileSync('src/pages/sitemap.xml.js', 'utf8'), /\/data`/);
});
