/* Sentences built from an app's plan table (lib/plan-facts.js). Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, formatUsd, getApp } from '../src/lib/apps.js';
import { agreedFreePlan, costAnswer, freeAnswer, FREE_ANSWER_SINCE, priceSentence } from '../src/lib/plan-facts.js';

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
    'Yes, Thing has a free plan (Starter): 3 projects. Paid plans start at $9 per user a month billed yearly (Pro). Checked 2026-12-21.'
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
    'Thing costs $15 per user a month, or $12 a month billed yearly (Pro, checked 2026-12-21). Listed prices run from Pro at $15 to Team at $40 per user a month.'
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
    'Thing costs $8 per user a month billed yearly (checked 2026-07-31).'
  );
  assert.match(costAnswer(priced(8, null, { basis: 'monthly; annual option is 49 USD/year' })), /costs \$8 a month \(/);
  assert.match(costAnswer(priced(53, null, { native: '39 GBP' })), /costs about \$53 a month/);
});

test('cost: a range compares one kind of billing and says which', () => {
  assert.match(
    costAnswer(priced(12, [plan('Solo', 12, 6), plan('Family', null, 8)])),
    / Listed prices with yearly billing run from Solo at \$6 to Family at \$8 a month\.$/
  );
  assert.match(
    costAnswer(priced(29, [plan('Solo', 29), plan('Team', 99), plan('Max', null, 199)])),
    / Listed prices with monthly billing run from Solo at \$29 to Team at \$99 a month\.$/
  );
  assert.match(
    costAnswer(priced(20, [plan('Solo', 20), plan('Team', 25, null, 'user')])),
    /Thing costs \$20 a month .* from Solo at \$20 a month to Team at \$25 per user a month\.$/
  );
  // one price, or only plans not everyone can buy: no range
  assert.doesNotMatch(costAnswer(priced(12, [plan('Solo', 12), plan('Student', 6), plan('Seats add-on', 90)])), /Listed prices/);
});

test('cost: without a headline price the plan table answers', () => {
  assert.equal(
    costAnswer(priced(null, [plan('Pro', null, 10, 'user'), plan('Business', null, 18, 'user')])),
    'Thing has paid plans from $10 per user a month billed yearly (Pro, checked 2026-12-21). The top listed price is Business at $18 per user a month billed yearly.'
  );
  assert.equal(
    costAnswer(priced(null, [plan('Core', 8)], { unit: 'usage' })),
    'Thing has one paid plan with a listed price, at $8 a month (Core, checked 2026-12-21). What you pay also depends on usage.'
  );
  assert.equal(
    costAnswer(priced(null, [plan('Lifetime', null), plan('Sync', 5)], { unit: 'one-time', plan: 'Lifetime' })),
    'Thing is sold as a one-time purchase (Lifetime, checked 2026-12-21). Its listed subscriptions start at $5 a month (Sync).'
  );
  assert.equal(costAnswer(priced(null, [plan('Enterprise', null)])), "Thing's pricing is usage-based or varies by plan.");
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
      assert.ok(a.includes(`$${formatUsd(app.priceMonthly, { grouped: true })}`), `${app.slug}: ${a}`);
      assert.match(a, /checked \d{4}-\d{2}-\d{2}\)/, app.slug);
    }
  }
  // A figure instead of "usage-based or varies".
  assert.match(costAnswer(getApp('gitkraken')), /^GitKraken has paid plans from \$/);
});
