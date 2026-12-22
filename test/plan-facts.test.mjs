/* Sentences built from an app's plan table (lib/plan-facts.js). Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { agreedFreePlan, freeAnswer, FREE_ANSWER_SINCE } from '../src/lib/plan-facts.js';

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
