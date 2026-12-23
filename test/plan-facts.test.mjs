/* Sentences built from an app's plan table (lib/plan-facts.js). Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { agreedFreePlan, costAnswer, freeAnswer, FREE_ANSWER_SINCE, isConverted, planPriceWord, priceSentence, usdText } from '../src/lib/plan-facts.js';

const plan = (name, monthly, annualPerMonth = null, per = 'workspace') => ({ name, monthly, annualPerMonth, per });
const make = (caps, tiers, more = {}, pricing = {}) => ({
  name: 'Thing',
  priceMonthly: null,
  pricing: { unit: 'flat', plan: null, freeTierCaps: caps, tiers, tiersCheckedOn: '2026-12-21', ...pricing },
  ...more,
});
const paid = [plan('Pro', 15, 12), plan('Team', 40, 33)];
const free = [plan('Free', 0, 0), ...paid];

test('is it free: yes, with the limits and the first paid plan', () => {
  assert.equal(
    freeAnswer(make('$0; 3 projects and 1 GB.', free)),
    'Yes, Thing has a free plan: 3 projects and 1 GB. Paid plans start at $15 a month, or $12 a month billed yearly (Pro). Checked 2026-12-21.'
  );
  assert.equal(
    freeAnswer(make('Starter: 3 projects', [plan('Starter', 0), plan('Pro', null, 9, 'user')], {}, { unit: 'per-seat' })),
    'Yes, Thing has a free plan (Starter): 3 projects. Paid plans start at $9 per user a month, billed yearly at $108 (Pro). Checked 2026-12-21.'
  );
});

test('is it free: no, with the trial when there is one', () => {
  assert.equal(
    freeAnswer(make('no free tier; 14-day trial, no card', paid)),
    'No, Thing has no free plan, only a 14-day trial. The cheapest paid plan is Pro at $15 a month, or $12 a month billed yearly. Checked 2026-12-21.'
  );
  assert.match(freeAnswer(make('no free tier; up to 30-day free trial', paid)), /^No, Thing has no free plan, only a free trial of up to 30 days\. /);
  assert.match(freeAnswer(make('no free tier or free trial (30-day money-back guarantee only)', paid)), /^No, Thing has no free plan\. /);
});

test('is it free: a name that is the paid edition is not free', () => {
  assert.match(
    freeAnswer({ ...make('10 songs', free), name: 'Thing Premium' }),
    /^No, Thing Premium is a paid plan, but there is also a free one: 10 songs\. /
  );
  assert.match(freeAnswer(make('10 songs', [plan('Free', 0), plan('Thing', 5)])), /^No, Thing is a paid plan/);
});

test('the cheapest plan is compared on the lowest price it is sold at', () => {
  const a = freeAnswer(make('no free tier', [plan('Family', null, 8), plan('Student', 3), plan('Extra add-on', 1), plan('Solo', 12, 6)]));
  assert.match(a, /The cheapest paid plan is Solo at \$12 a month, or \$6 a month billed yearly\./);
});

test('is it free: left out when the check is old, the fields disagree or it is not sold', () => {
  assert.equal(freeAnswer(make('3 projects', free, {}, { tiersCheckedOn: '2026-11-30' })), null);
  assert.equal(freeAnswer(make('3 projects', free, {}, { tiersCheckedOn: null })), null);
  assert.equal(freeAnswer(make(null, free)), null);
  for (const caps of ['3 projects']) assert.equal(freeAnswer(make(caps, paid)), null, 'limits without a $0 plan');
  for (const caps of [
    'no free tier; 14-day trial',
    'No monthly fee; takes 5% of sales',
    'Test mode is free; no production free tier',
    '$0 setup; every sale costs 3%',
  ]) assert.equal(freeAnswer(make(caps, free)), null, caps);
  assert.equal(freeAnswer(make('no hosted free plan; the open-source edition is free', paid)), null);
  for (const more of [{ discontinued: 'shut down' }, { salesEndedOn: '2026-12-01' }, { productChangedOn: '2026-12-01' }]) {
    assert.equal(freeAnswer(make('3 projects', free, more)), null);
  }
});

test('is it free, all apps: only recent checks, whole sentences, never a contradiction', () => {
  let shown = 0;
  for (const app of allApps()) {
    const a = freeAnswer(app);
    if (!a) continue;
    shown++;
    assert.ok(app.pricing.tiersCheckedOn >= FREE_ANSWER_SINCE, app.slug);
    assert.ok(a.endsWith(`Checked ${app.pricing.tiersCheckedOn}.`), app.slug);
    assert.doesNotMatch(a, /undefined|null|NaN|\.\.|;\.| \.| {2}|\(\)/, app.slug);
    const zero = app.pricing.tiers.some((t) => t.monthly === 0);
    assert.equal(a.startsWith('Yes, ') || a.includes('there is also a free one'), zero, app.slug);
    assert.equal(agreedFreePlan(app), zero ? 'yes' : 'no', app.slug);
  }
  assert.ok(shown >= 60, `${shown} shown`);
  for (const slug of ['gumroad', 'patreon', 'bento', 'memberful', 'leadpages', 'lemon-squeezy']) assert.equal(freeAnswer(getApp(slug)), null, slug);
  assert.match(freeAnswer(getApp('spotify-premium')), /^No, Spotify Premium is a paid plan/);
});

const priced = (priceMonthly, tiers, pricing = {}, more = {}) =>
  make(null, tiers, { priceMonthly, ...more }, { plan: 'Pro', checkedOn: '2026-07-31', ...pricing });
const user = (t) => ({ ...t, per: 'user' });

test('cost: plan, per user, yearly billing, the range and the check date', () => {
  assert.equal(
    costAnswer(priced(15, free.map(user), { unit: 'per-seat' })),
    'Thing costs $15 per user a month, or $12 a month billed yearly (Pro, checked 2026-12-21). The top listed price is Team at $40 per user a month.'
  );
  // the headline is the yearly-billing price
  assert.equal(
    costAnswer(priced(12, [paid[0]])),
    'Thing costs $12 a month billed yearly, or $15 billed monthly (Pro, checked 2026-12-21).'
  );
  // no plan table: the headline and its own check date
  assert.equal(costAnswer(priced(1500, null)), 'Thing costs $1,500 a month (Pro, checked 2026-07-31).');
  assert.equal(
    costAnswer(priced(8, null, { basis: 'monthly per user, billed annually', unit: 'per-seat', plan: 'Typical paid plan' })),
    'Thing costs $8 per user a month, billed yearly at $96 (checked 2026-07-31).'
  );
  assert.match(costAnswer(priced(8, null, { basis: 'monthly; annual option is 49 USD/year' })), /costs \$8 a month \(/);
  assert.match(costAnswer(priced(53, null, { convertedFrom: 'GBP' })), /costs about \$53 a month \(Pro, billed in British pounds, checked/);
});

test('cost: the top plan is a plan everyone can buy, with its own billing', () => {
  assert.match(costAnswer(priced(12, [plan('Solo', 12, 6), plan('Team', null, 33)])), / The top listed price is Team at \$33 a month billed yearly\.$/);
  assert.match(
    costAnswer(priced(20, [plan('Solo', 20), plan('Team', 25, null, 'user')])),
    /Thing costs \$20 a month .* The top listed price is Team at \$25 per user a month\.$/
  );
  assert.doesNotMatch(costAnswer(priced(12, [plan('Solo', 12), plan('Student', 6), plan('Seats add-on', 90)])), /top listed/);
});

test('cost: without a headline price the plan table answers', () => {
  assert.equal(
    costAnswer(priced(null, [plan('Pro', null, 10, 'user'), plan('Business', null, 18, 'user')])),
    'Thing has paid plans from $10 per user a month, billed yearly at $120 (Pro, checked 2026-12-21). The top listed price is Business at $18 per user a month billed yearly.'
  );
  assert.equal(
    costAnswer(priced(null, [plan('Core', 8)], { unit: 'usage' })),
    'Thing has one paid plan with a listed price, at $8 a month (Core, checked 2026-12-21). What you pay also depends on usage.'
  );
  assert.equal(
    costAnswer(priced(null, [plan('Lifetime', null), plan('Sync', 5)], { unit: 'one-time', plan: 'Lifetime' })),
    'Thing is sold as a one-time purchase (Lifetime, checked 2026-12-21). Its listed subscriptions start at $5 a month (Sync).'
  );
  assert.equal(costAnswer(priced(null, [plan('Enterprise', null)])), 'This page has no confirmed price for Thing today.');
});

test('cost: a product closed to new customers says who pays, a gone or replaced one has no price sentence', () => {
  assert.equal(
    costAnswer(priced(9, paid, { plan: 'Personal' }, { salesEndedOn: '2026-12-01' })),
    'Thing costs existing customers $9 a month (Personal, checked 2026-07-31).'
  );
  assert.equal(priceSentence(priced(9, paid, {}, { discontinued: 'shut down' })), null);
  assert.equal(priceSentence(priced(9, paid, {}, { productChangedOn: '2026-12-01' })), null);
});

test('cost, all apps: whole sentences, the headline price named, no plan table left unused', () => {
  for (const app of allApps()) {
    if (app.discontinued || app.productChangedOn) continue;
    const a = costAnswer(app);
    assert.doesNotMatch(a, /undefined|null|NaN|\.\.|\$0(?![.\d])| \.| {2}|\(\)|\(,/, app.slug);
    assert.match(a, /\.$/, app.slug);
    if (app.priceMonthly != null) {
      assert.ok(a.includes(usdText(app.priceMonthly, isConverted(app))), `${app.slug}: ${a}`);
      assert.match(a, /checked \d{4}-\d{2}-\d{2}\)/, app.slug);
    }
  }
  // A figure instead of "usage-based or varies".
  assert.match(costAnswer(getApp('gitkraken')), /^GitKraken costs \$10 per user a month, billed yearly at \$120 \(Pro, /);
});

test('a plan without a monthly or yearly price: the cell says why', () => {
  const word = (name, limits = null, notes = null, more = {}) => planPriceWord({ name, monthly: null, annualPerMonth: null, limits, notes, ...more });
  for (const row of [
    ['Enterprise'], ['Enterprise', '10 users; 100 GB'], ['Custom module bundle'],
    ['Teams', 'Custom seats, onboarding and team controls.'], ['Business', '25+ users; custom contract'], ['Growth', '1 project', 'Quote only.'],
    ['Plus', '1 TB storage', 'Contact sales.'], ['Corporate', null, 'Contact Alfred for volume licensing.'], ['Lab plans', 'Price on request.'],
    ['Enterprise', 'Unlimited storage; $0.01/minute overage.', 'Quote required.'],
  ]) assert.equal(word(...row), 'custom', row.join(' | '));
  for (const row of [
    ['Family', 'Up to 5 members'], ['Pro', '2 TB; analytics and custom domain.'], ['Ultra', '20,000 credits/month; up to 100 custom domains.'],
    ['Business', '30-day Enterprise trial includes Business features'], ['Pro', 'Unlimited clients, proposals, contracts and invoices'],
    ['One-time 250 hours', '250 processed hours', 'The price could not be read.'], ['Plus'],
  ]) assert.equal(word(...row), 'not confirmed', row.join(' | '));
  assert.equal(word('Included with Datadog', null, 'No extra cost with any Datadog subscription.'), 'included');
  // The price of a renewal is no price of the plan.
  assert.equal(word('Desktop Only', 'Perpetual licence', 'Prime renews at $33/year after year 1.'), 'not confirmed');
  assert.equal(word('Premium', 'All features', 'An offer below $24/year is shown, but no standard renewal price.'), '—');
  assert.equal(word('Basic', 'Perpetual licence', 'One-time purchase: $35; optional renewal is $19/year.'), 'one-time');
  // A price we have is never called unconfirmed.
  assert.equal(word('Lifetime', null, null, { once: 49.99 }), '$49.99 once');
  assert.equal(word('Bulk', null, null, { once: 6500 }), '$6,500 once');
  assert.equal(word('Lifetime', 'All features', 'One-time purchase: $49.'), 'one-time');
  assert.equal(word('Boost', '15 clips', 'IDR 25.000 once; credits never expire.'), 'one-time');
  assert.equal(word('Agency Lifetime (Enterprise)', null, 'One-time $990 purchase.'), 'one-time');
  assert.equal(word('Single Licence', '1 user on up to 2 Macs', 'One-time £40.'), 'one-time');
  // A price that fits neither column: a dash, and the row's text has it.
  for (const limits of [
    '£40 once; 1 user', '€24.99 a year in Europe; 3 Macs', 'IDR 25.000 once; 15 clips', 'From $200 per passenger', 'From about $2,500 a year; SSO',
    'About $30 per month of use', 'US$10.99 once', '15% of the tax credit obtained', '10% Substack fee on paid subscriptions', '$0.0110/hour at 0-100 ops/s',
    'Starting at $0.08/hour', 'Dedicated cluster starting at $0.08/hour', 'Package price shown as $199', '5 users; announced: $4,800 a year plus credits.',
  ]) assert.equal(word('Pro', limits), '—', limits);
  assert.equal(word('Enterprise', 'From about $2,500 a year; SSO', 'Custom pricing.'), '—');
  assert.equal(word('Enterprise', 'Quote; some contracts start at $20,000 a year'), 'custom');
  // So far only a note has it.
  for (const notes of ['IDR 25.000 a week.', 'Upgrades from $12.', '20% of each sale.', '$0.10 per page.', 'Sold at a promotional price; the regular price is not confirmed.']) assert.equal(word('Pro', '15 clips', notes), '—', notes);
  for (const limits of ['99.95% uptime', '50% more credits than Pro', '3 projects']) assert.equal(word('Pro', limits), 'not confirmed', limits);
  assert.equal(word('Pay as you go', 'Per-second billing', null, { kind: 'usage' }), 'billed by use');
  assert.equal(word('Quarterly', 'All features', '$57 every three months.'), '—');
});

test('no plan on the site is called unconfirmed next to its price, or custom without a reason', () => {
  const words = new Set();
  for (const a of allApps()) for (const t of a.pricing?.tiers ?? []) {
    if (t.monthly != null || t.annualPerMonth != null) continue;
    const word = planPriceWord(t);
    const said = `${t.limits ?? ''} ${t.notes ?? ''}`;
    words.add(word.replace(/^\$[\d,.]+/, '$'));
    if (word === 'not confirmed') assert.doesNotMatch(said.replace(/[^.;]*\brenews at \$\d[^.;]*/g, ''), /[$€£¥₹]\s?\d|\b(?:IDR|EUR|GBP|USD|INR|RON) ?\d|\d% of\b|promotional price|contact sales|custom (?:quote|price)/i, `${a.slug}, ${t.name}`);
    if (word === 'custom') assert.match(`${t.name} ${said}`, /enterprise|custom|quot|contact|contract|request/i, `${a.slug}, ${t.name}`);
  }
  for (const w of words) assert.ok(['$ once', 'one-time', 'billed by use', 'included', 'included with a paid plan', 'custom', '—', 'not confirmed'].includes(w), w);
});
