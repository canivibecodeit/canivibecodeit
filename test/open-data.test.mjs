/* The open dataset (lib/open-data.js, /data, /data/<file>). The first two
   tests are the lock on what leaves the building. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { allApps, getApp, isGone, isRepurposed } from '../src/lib/apps.js';
import { newestDay } from '../src/lib/freshness.js';
import {
  FILES, FILE_NAMES, dataFile, dataset, datasetLd, hasFreePlan, lastChecked, mainPrice, numbers,
  pageDescription, pageTitle, planPrices, statements, toCsv,
} from '../src/lib/open-data.js';

/* The allow-list, written out a second time on purpose. Before adding a name
   here: is it meant for readers? Notes, confidence marks, and anything about
   sponsors, votes or visitors never are. */
const ALLOWED = {
  apps: ['slug', 'name', 'page', 'website', 'category', 'verdict', 'verdict_reason', 'verified_in_one_shot', 'product_status', 'price_usd_month', 'price_plan', 'price_unit', 'price_billing', 'price_status', 'original_currency', 'original_price_month', 'price_checked_on', 'price_source', 'free_plan', 'free_plan_limits', 'free_picks', 'open_source_picks'],
  plans: ['app', 'app_name', 'plan', 'price_usd_month', 'price_usd_month_billed_yearly', 'price_usd_once', 'priced_per', 'limits', 'price_status', 'original_currency', 'original_price_month', 'original_price_month_billed_yearly', 'checked_on', 'source'],
  picks: ['app', 'app_name', 'pick', 'pick_url', 'type', 'license', 'repository', 'platforms', 'hosting', 'runs', 'what_it_lacks', 'checked_on'],
};
const JSON_HEAD = ['name', 'source', 'license', 'license_url', 'newest_check', 'rows', 'data'];

const text = (name) => dataFile(name).body.toString('utf8');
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
    assert.equal(r.verified_in_one_shot, a.verifiedOneShot === true);
  }
  for (const r of plans) assert.equal(r.price_status === 'last seen', isGone(getApp(r.app)) || isRepurposed(getApp(r.app)), r.app);
});

test('a converted price carries the vendor’s own amount, or is left out', () => {
  const at = { slug: 'x', pricing: { tiers: [] } };
  const tier = (over) => ({ name: 'Pro', monthly: 25.66, annualPerMonth: null, per: 'user', limits: null, notes: null, ...over });
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ annualPerMonth: 21.38, limits: '€24 a month, or €20 billed yearly; 1 user' })), { month: 25.66, yearly: 21.38, currency: 'EUR', own: [24, 20] });
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'GBP' } }, tier({ annualPerMonth: 21.38, limits: '£33 a month, or £2,990 a year' })).own, [33, 249.17]);
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ limits: '1 user' })), { month: null, yearly: null, currency: null, own: [null, null] });
  assert.equal(planPrices(at, tier({ notes: 'Published in EUR; converted at the ECB rate.' })).month, null);
  assert.equal(planPrices(at, tier({ notes: 'Annual price converted to a monthly equivalent.' })).month, 25.66);
  assert.deepEqual(planPrices({ ...at, pricing: { convertedFrom: 'EUR' } }, tier({ vendorPrice: { monthly: 24 } })).own, [24, null]);
  assert.equal(mainPrice({ slug: 'x', priceMonthly: 11, pricing: { notes: 'Approximate USD equivalent.' } }).price, null);
  assert.deepEqual(mainPrice({ slug: 'x', priceMonthly: 17.57, pricing: { native: '79,90 RON' } }), { price: 17.57, currency: 'RON', own: 79.9 });
  // An amount from vendor-prices.json counts only next to the price it belongs to.
  const amie = structuredClone(getApp('amie'));
  const pro = amie.pricing.tiers.find((t) => t.name === 'Pro');
  Object.assign(pro, { monthly: 30, notes: null });
  assert.deepEqual(planPrices(amie, pro).own, [null, null]);

  // The amounts of one vendor all follow one exchange rate, so none is misread.
  const { plans } = dataset();
  const rates = new Map();
  for (const r of plans) {
    for (const [usd, own] of [[r.price_usd_month, r.original_price_month], [r.price_usd_month_billed_yearly, r.original_price_month_billed_yearly]]) {
      if (own == null) continue;
      assert.ok(usd > 0 && r.original_currency, `${r.app} ${r.plan}`);
      rates.set(r.app, [...(rates.get(r.app) ?? []), usd / own]);
    }
  }
  assert.ok(rates.size > 30);
  // Weglot's dollar amounts are the vendor's own estimates, in whole dollars.
  for (const [app, list] of rates) assert.ok(Math.max(...list) / Math.min(...list) < (app === 'weglot' ? 1.04 : 1.01), `${app}: ${list}`);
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
  for (const [slug, answer] of [['todoist', 'yes'], ['n8n-cloud', 'unknown'], ['freeagent', 'unknown'], ['macrofactor', 'no'], ['webstudio-cloud', 'yes']]) assert.equal(hasFreePlan(getApp(slug)), answer, slug);
});

test('the numbers on the page can be counted again from the files', () => {
  const d = numbers();
  const apps = JSON.parse(text('apps.json')).data;
  const plans = JSON.parse(text('plans.json')).data;
  assert.equal(d.apps, allApps().length);
  assert.equal(d.verdicts.yes + d.verdicts.kinda + d.verdicts.no, d.apps);
  assert.equal(d.free.yes + d.free.no + d.free.unknown, d.apps);
  assert.equal(d.withOpenSource, apps.filter((r) => r.open_source_picks > 0).length);
  assert.equal(d.oneShot, allApps().filter((a) => a.verifiedOneShot).length);
  const off = plans.filter((r) => r.price_status !== 'last seen' && r.price_usd_month > 0 && r.price_usd_month_billed_yearly > 0).map((r) => 1 - r.price_usd_month_billed_yearly / r.price_usd_month).sort((a, b) => a - b);
  assert.equal(d.yearly.plans, off.length);
  assert.equal(d.yearly.off, Math.round(off[Math.floor(off.length / 2)] * 100));
  for (const [key, total] of [['prices', d.apps], ['plans', d.withPlans], ['picks', d.picks]]) assert.equal(d.months.reduce((s, m) => s + m[key], 0), total, key);
  const ids = statements().map((s) => s.id);
  assert.deepEqual(ids, ['verdicts', 'one-shot', 'open-source', 'free-plan', 'yearly-billing', 'free-tools'], 'anchors are cited elsewhere: add, never rename');
  for (const s of statements()) {
    assert.doesNotMatch(s.claim + s.how, /undefined|null|NaN|—|, not |\bbest\b/, s.id);
    assert.match(s.claim, /\d.*[.]$/);
  }
});

test('title, description and structured data', () => {
  assert.ok(pageTitle().length <= 65, pageTitle());
  assert.ok(pageDescription().length <= 160, pageDescription());
  assert.doesNotMatch(pageTitle() + pageDescription(), /\b(?:best|top|largest|biggest|only|ultimate)\b|—/i);
  const ld = datasetLd();
  assert.equal(ld.dateModified, lastChecked());
  assert.equal(lastChecked(), newestDay(allApps().flatMap((a) => [a.pricing.checkedOn, a.pricing.tiersCheckedOn, a.statusNote?.date, ...a.alternatives.flatMap((x) => [x.checkedOn, x.facts?.checkedOn])])));
  assert.ok(ld.description.length >= 50 && ld.description.length <= 5000);
  assert.deepEqual(ld.distribution.map((x) => x.contentUrl), FILE_NAMES.map((f) => `https://canivibecodeit.com/data/${f}`));
  assert.ok(ld.distribution.every((x) => ['text/csv', 'application/json'].includes(x.encodingFormat)));
});

test('the page types no number, and the site links to it', () => {
  const page = readFileSync('src/pages/data.astro', 'utf8').split('<style>')[0].split('<main')[1];
  assert.equal(page.match(/<h1[\s>]/g).length, 1);
  assert.doesNotMatch(page.replace(/style="[^"]*"/g, '').replace(/<\/?h\d/g, ''), /\d{2,}|%|\$\d|—/);
  assert.ok(!allApps().some((a) => a.slug === 'data'), 'the address is taken');
  for (const f of ['src/layouts/Base.astro', 'src/pages/stats.astro', 'src/pages/terms.astro']) assert.match(readFileSync(f, 'utf8'), /'\/data'|"\/data"/, f);
  assert.match(readFileSync('src/pages/sitemap.xml.js', 'utf8'), /\/data`/);
});
