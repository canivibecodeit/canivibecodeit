/* The free plans of paid products as numbers (lib/free-limits.js) and the
   table of a category guide made from them. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsByCategory, getApp, isOnSale } from '../src/lib/apps.js';
import { allHubs, buildHub, GATE, hubSummary, hubText, mainPrice, staleParts } from '../src/lib/category-hub.js';
import { capsProblems, FREE_QUESTIONS, FREE_TABLES, freeLimitsProblems, freeTable, limitText, morePages, MIN_ANSWERS, MIN_ROWS, NOT_STATED, paidPlan, plural } from '../src/lib/free-limits.js';
import { freePlan, usdText } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

const DAY = 86_400_000;
const withLimits = allApps().filter((a) => a.pricing?.freeLimits);
const newest = withLimits.map((a) => a.pricing.freeLimits.checkedOn).sort().at(-1);
const now = Date.parse(`${newest}T12:00:00Z`);
const cats = Object.keys(FREE_TABLES);
const tables = Object.fromEntries(cats.map((c) => [c, buildHub(c, { now }).freePlanTable]));

// a copy of an entry with other values under pricing
const change = (slug, edit) => {
  const app = structuredClone(getApp(slug));
  edit(app.pricing, app);
  return app;
};

test('the sentence and the numbers of a free plan say the same, in every entry', () => {
  assert.ok(withLimits.length >= 60);
  for (const app of withLimits) assert.deepEqual(freeLimitsProblems(app), [], app.slug);
});

test('a number changed on one side only is a problem', () => {
  const one = (slug, edit) => validateApp(change(slug, edit)).filter((p) => p.includes('freeLimits says'));
  assert.deepEqual(one('typeform', () => {}), []);
  // the numbers change, the sentence does not
  assert.ok(one('typeform', (p) => { p.freeLimits.limits.responses.number = 100; }).length > 0);
  assert.ok(one('calendly', (p) => { p.freeLimits.limits.links.number = 2; }).length > 0);
  assert.ok(one('jotform', (p) => { p.freeLimits.limits.forms = { number: 'unlimited' }; }).length > 0);
  // the sentence changes, the numbers do not
  assert.ok(one('youcanbookme', (p) => { p.freeTierCaps = p.freeTierCaps.replace('30 bookings', '50 bookings'); }).length > 0);
  // so do the second number of a vendor that disagrees with itself, and the cap inside a cap
  assert.ok(one('surveysparrow', (p) => { p.freeLimits.limits.responses.or.number = 60; }).length > 0);
  assert.ok(one('supernormal', (p) => { p.freeLimits.limits.ai.most.number = 6; }).length > 0);
  // every number is tied to the sentence, where the entry has one
  for (const app of withLimits.filter((a) => a.pricing.freeTierCaps && a.pricing.freeLimits.limits !== 'unread')) {
    for (const [key, l] of Object.entries(app.pricing.freeLimits.limits ?? {})) {
      if (typeof l.number !== 'number') continue;
      const other = change(app.slug, (p) => { p.freeLimits.limits[key].number = 987654; });
      assert.ok(capsProblems(other).length > 0, `${app.slug}: ${key}`);
    }
  }
});

test('the validator refuses a field it cannot print', () => {
  const bad = (edit) => freeLimitsProblems(change('calendly', edit));
  assert.deepEqual(bad(() => {}), []);
  assert.ok(bad((p) => { p.freeLimits.checkedOn = '22 Dec'; }).some((x) => x.includes('checkedOn')));
  assert.ok(bad((p) => { p.freeLimits.url = 'calendly.com'; }).some((x) => x.includes('url')));
  assert.ok(bad((p) => { p.freeLimits.paidPlan = 'Gold'; }).some((x) => x.includes('is not a plan')));
  assert.ok(bad((p) => { p.freeLimits.limits.seats = { number: 1, unit: 'seat' }; }).some((x) => x.includes('is not one of')));
  assert.ok(bad((p) => { p.freeLimits.limits.links = { number: 1 }; }).some((x) => x.includes('unit is required')));
  assert.ok(bad((p) => { p.freeLimits.limits.links.period = 'fortnight'; }).some((x) => x.includes('period must be')));
  assert.ok(bad((p) => { p.freeLimits.limits = null; }).some((x) => x.includes('the plan table has a free plan')));
  assert.ok(freeLimitsProblems(change('savvycal', (p) => { p.freeLimits.limits = { links: { number: 1, unit: 'link' } }; })).some((x) => x.includes('says there is none')));
  assert.ok(bad((p) => { p.freeLimits.more = p.freeLimits.url; }).some((x) => x.includes('second page')));
  assert.deepEqual(bad((p) => { p.freeLimits.more = ['https://calendly.com/a', 'https://calendly.com/b']; }), []);
  for (const more of [[], [''], ['https://calendly.com/a', 'https://calendly.com/a']]) assert.ok(bad((p) => { p.freeLimits.more = more; }).some((x) => x.includes('second page')));
  // only "unlimited" may say what of
  assert.equal(limitText({ number: 'unlimited', unit: 'AI summary', note: 'AI chat included' }), 'unlimited AI summaries; AI chat included');
  assert.ok(bad((p) => { p.freeLimits.limits.links = { number: 'limited', unit: 'link' }; }).some((x) => x.includes('goes with a number')));
  assert.ok(bad((p) => { p.freeLimits.limits.links.most = { number: 5, period: 'often' }; }).some((x) => x.includes('.most must be')));
  assert.ok(bad((p) => { p.freeLimits.only = { free: 'polls', paid: 'links' }; }).some((x) => x.includes('.only is')));
  assert.ok(freeLimitsProblems(change('acuity-scheduling', (p) => { p.freeLimits.limits = 'unread'; })).some((x) => x.includes('no free plan')));
  assert.deepEqual(freeLimitsProblems({ pricing: {} }), []);
});

test('each table asks the same questions of every row, sorted by name', () => {
  for (const cat of cats) {
    const t = tables[cat];
    assert.ok(t && t.rows.length >= MIN_ROWS, cat);
    assert.ok(FREE_TABLES[cat].ask.length >= 3 && FREE_TABLES[cat].ask.length <= 4, cat);
    assert.deepEqual(t.heads, FREE_TABLES[cat].ask.map((k) => FREE_QUESTIONS[k].head));
    for (const list of [t.rows, t.short, t.none, t.unread]) {
      const names = list.map((r) => r.name);
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')), cat);
    }
    for (const r of t.rows) {
      assert.deepEqual(r.answers.map((a) => a.key), FREE_TABLES[cat].ask, r.slug);
      assert.ok(r.answers.filter((a) => a.limit !== null).length >= MIN_ANSWERS, r.slug);
      for (const a of r.answers) assert.equal(a.text === NOT_STATED, a.limit === null, r.slug);
    }
  }
});

test('a row is the entry: its limits, its first paid plan, its page and its day', () => {
  for (const cat of cats) {
    const t = tables[cat];
    for (const r of [...t.rows, ...t.short, ...t.none, ...t.unread]) {
      const app = getApp(r.slug);
      const f = app.pricing.freeLimits;
      assert.equal(app.category, cat);
      assert.ok(isOnSale(app), r.slug);
      assert.equal(r.url, f.url);
      assert.match(r.url, /^https:\/\//);
      assert.equal(r.checkedOn, f.checkedOn);
      assert.deepEqual(r.more, morePages(f));
      if (r.paid) {
        const tier = app.pricing.tiers?.find((x) => x.name === f.paidPlan);
        if (tier) assert.deepEqual([r.paid.monthly, r.paid.yearly], [tier.monthly, tier.annualPerMonth], r.slug);
        else assert.equal(r.paid.monthly, app.priceMonthly, r.slug);
      }
      for (const a of r.answers ?? []) if (a.limit) assert.equal(a.text, limitText(f.limits[a.key]));
    }
    // "no free plan" is what the entry says too
    for (const r of t.none) assert.notEqual(freePlan(getApp(r.slug)), 'yes', r.slug);
    for (const r of [...t.rows, ...t.short]) assert.notEqual(freePlan(getApp(r.slug)), 'no', r.slug);
    for (const r of t.rows) assert.ok(r.paid, `${r.slug} needs freeLimits.paidPlan`);
  }
});

test('the first paid plan is the cheapest one a single customer can buy', () => {
  for (const app of withLimits) {
    const first = paidPlan(app);
    if (!first) continue;
    const sameBilling = first.monthly > 0 ? (x) => x.monthly : (x) => (x.monthly > 0 ? null : x.annualPerMonth);
    const price = first.monthly > 0 ? first.monthly : first.yearly;
    for (const x of app.pricing.tiers ?? []) {
      if (!(sameBilling(x) > 0) || sameBilling(x) >= price) continue;
      assert.match(`${x.name} ${x.limits} ${x.notes ?? ''}`, /minimum \d+ (?:seats|users)|credits|add-on|\.edu email/i, `${app.slug}: ${x.name} is cheaper than ${first.name}`);
    }
  }
});

test('the sentence above a table counts its rows', () => {
  const capped = (t, key) => t.rows.filter((r) => typeof r.answers.find((a) => a.key === key).limit?.number === 'number' || r.answers.find((a) => a.key === key).limit?.number === 'limited');
  const s = tables.scheduling;
  assert.ok(s.lead.startsWith(`${capped(s, 'links').length} of these ${s.rows.length} free plans limit how many booking pages or types you can have`), s.lead);
  assert.ok(s.lead.includes(`${capped(s, 'bookings').length} limit how many bookings or clients you can take`), s.lead);
  const f = tables.forms;
  assert.ok(f.lead.startsWith(`${capped(f, 'responses').length} of these ${f.rows.length} free plans limit how many responses you can collect`), f.lead);
  assert.ok(f.lead.includes(`${f.rows.filter((r) => r.answers.at(-1).limit === 'stays').length} keep the vendor's badge`), f.lead);
  const m = tables['meeting-notes'];
  assert.ok(m.lead.startsWith(`${capped(m, 'recordings').length} of these ${m.rows.length} free plans limit how much you can record`), m.lead);
  assert.ok(m.lead.includes(`${capped(m, 'history').length} limit how long or how much is kept`), m.lead);
  for (const cat of cats) assert.ok(hubText(buildHub(cat, { now })).includes(tables[cat].lead), cat);
});

test('one page prints one price per product', () => {
  for (const cat of cats) {
    const hub = buildHub(cat, { now });
    const t = hub.freePlanTable;
    for (const r of [...t.rows, ...t.short, ...t.none, ...t.unread]) {
      const listed = hub.prices.get(r.slug);
      if (!r.paid) {
        assert.equal(listed, undefined, r.slug);
        continue;
      }
      assert.equal(listed.amount, mainPrice(r.paid), r.slug);
      assert.equal(listed.text, `${usdText(mainPrice(r.paid), r.paid.converted)}/mo`, r.slug);
      const yes = hub.rebuild.find((x) => x.slug === r.slug);
      if (yes) assert.equal(yes.price, listed.text, r.slug);
    }
  }
  // the list of all paid apps on the page takes the same field
  assert.match(readFileSync('src/pages/category/[cat].astro', 'utf8'), /<AppRow [^>]*price=\{hub\?\.prices\.get\(app\.slug\)\}/);
  assert.match(readFileSync('src/components/AppRow.astro', 'utf8'), /const priceText = price\?\.text \?\? listPrice\(/);
  // a guide without the table keeps the headline prices
  assert.equal(allHubs({ now }).find((h) => !cats.includes(h.cat)).prices.size, 0);
});

test('a price we converted to dollars says "about"', () => {
  const about = (edit) => paidPlan(change('grain', edit)).converted;
  assert.equal(about(() => {}), false);
  assert.equal(about((p) => { p.convertedFrom = 'EUR'; }), true);
  assert.equal(about((p) => { p.tiers.find((x) => x.name === p.freeLimits.paidPlan).notes = 'Converted from EUR 25 monthly.'; }), true);
  for (const app of withLimits.filter((a) => a.pricing.convertedFrom && paidPlan(a))) assert.equal(paidPlan(app).converted, true, app.slug);
  assert.equal(usdText(28.84, true), 'about $29');
  assert.equal(usdText(10.4, true), 'about $10');
  assert.equal(usdText(5.34, true), 'about $5.34');
  assert.equal(usdText(9.9, false), '$9.90');
});

test('the summary sends readers who want no software to the table', () => {
  const s = hubSummary(buildHub('meeting-notes', { now }));
  assert.equal(s.plans, `See what the free plans of ${tables['meeting-notes'].rows.length} paid products give you.`);
  for (const h of allHubs({ now })) assert.equal(Boolean(hubSummary(h).plans), Boolean(h.freePlanTable) && h.counts.open === h.counts.picks, h.cat);
  assert.match(readFileSync('src/components/CategoryHub.astro', 'utf8'), /href="#free-plans"/);
  assert.match(readFileSync('src/components/FreePlanTable.astro', 'utf8'), /id="free-plans"/);
});

test('an old check drops the row, too few rows drop the table, and the check script hears of it', () => {
  const t = tables.scheduling;
  const old = new Date(now - (GATE.priceMaxDays + 1) * DAY).toISOString().slice(0, 10);
  const aged = (slugs) => allApps().map((a) => (slugs.includes(a.slug) ? change(a.slug, (p) => { p.freeLimits.checkedOn = old; }) : a));
  const one = buildHub('scheduling', { now, apps: aged([t.rows[0].slug]) });
  assert.deepEqual(one.freePlanTable.rows.map((r) => r.slug), t.rows.slice(1).map((r) => r.slug));
  assert.ok(one.freePlanTable.lead.includes(`of these ${t.rows.length - 1} free plans`));
  assert.deepEqual(staleParts(one, aged([t.rows[0].slug]), now).freePlans.map((x) => x.name ?? x), [t.rows[0].name]);
  const most = t.rows.slice(MIN_ROWS - 1).map((r) => r.slug);
  assert.equal(buildHub('scheduling', { now, apps: aged(most) }).freePlanTable, null);
  for (const cat of cats) {
    assert.equal(buildHub(cat, { now: now + 1000 * DAY }).freePlanTable, null, cat);
  }
  // a day in the future is no check
  assert.equal(freeTable('forms', appsByCategory('forms'), { maxDays: GATE.priceMaxDays, now: Date.parse('2026-01-01') }), null);
});

test('a guide has the table or the list of sentences, not both', () => {
  for (const cat of cats) assert.deepEqual(buildHub(cat, { now }).freePlans, [], cat);
  const others = allHubs({ now }).filter((h) => !cats.includes(h.cat));
  for (const h of others) assert.equal(h.freePlanTable, null, h.cat);
  assert.ok(others.some((h) => h.freePlans.length > 0));
});

test('how a limit reads', () => {
  assert.equal(limitText(undefined), 'not stated');
  assert.equal(limitText({ number: 'unlimited' }), 'unlimited');
  assert.equal(limitText({ number: 'limited' }), 'limited, no number given');
  assert.equal(limitText({ number: 'unclear' }), 'their pages disagree');
  assert.equal(limitText({ number: 1, unit: 'event type' }), '1 event type');
  assert.equal(limitText({ number: 1000, unit: 'response', period: 'month' }), '1,000 responses a month');
  assert.equal(limitText({ number: 10, unit: 'result', per: 'form' }), '10 results per form');
  assert.equal(limitText({ number: 0, unit: 'published form' }), 'no published forms');
  assert.equal(limitText({ number: 5, unit: 'hour', period: 'unknown' }), '5 hours (period not stated)');
  assert.equal(limitText({ number: 40, unit: 'recording', period: 'week' }), '40 recordings a week');
  assert.equal(limitText({ number: 15, unit: 'credit', period: 'month', most: { number: 5, period: 'day' } }), '15 credits a month, at most 5 a day');
  assert.equal(limitText({ number: 10, unit: 'meeting', period: 'month', note: 'unlimited in its apps' }), '10 meetings a month; unlimited in its apps');
  assert.equal(limitText({ number: 75, unit: 'response', period: 'quarter', or: { number: 50, period: 'month' } }), '75 responses a quarter or 50 responses a month (their pages disagree)');
  assert.equal(limitText({ number: 0, unit: 'teammate' }), 'no teammates');
  assert.equal(plural('AI query'), 'AI queries');
  assert.equal(plural('minute of live suggestions'), 'minutes of live suggestions');
});

test('every row of the page carries the vendor link and the day', () => {
  const src = readFileSync('src/components/FreePlanTable.astro', 'utf8');
  assert.match(src, /class="fp-day">\s*<span>\s*<a href=\{r\.url\} target="_blank" rel="nofollow noopener">\{day\(r\.checkedOn\)\}/);
  assert.match(readFileSync('src/components/CategoryHub.astro', 'utf8'), /\{hub\.freePlanTable && <FreePlanTable table=\{hub\.freePlanTable\} \/>\}/);
});

test('the first paid plan says when its price is not the whole story', () => {
  const life = paidPlan(getApp('tidycal'));
  assert.deepEqual(life.once, { name: 'Individual Lifetime', price: 29 });
  assert.match(paidPlan(getApp('surveymonkey')).condition, /\$25\/mo yearly rate only in the US, UK and Australia/);
  assert.equal(paidPlan(getApp('tally')).once, undefined);
});
