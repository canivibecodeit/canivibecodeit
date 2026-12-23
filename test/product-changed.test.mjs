/* productChangedOn: the vendor now sells a different product under the name.
   The page stays a review of the old one. Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, getApp, hasLivePrice, isRepurposed, monthlySpend, priceLabel, priceRemark } from '../src/lib/apps.js';
import { altHead, paidAlternatives } from '../src/lib/alt-page.js';
import { priceClause } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

const statusNote = { text: 'Moz now sells a calendar.', date: '2026-12-22', url: 'https://moz.com/products/pro/pricing' };
const app = { ...getApp('moz-pro'), statusNote, productChangedOn: '2026-12-22' };
const problems = (extra) => validateApp({ ...app, ...extra });

test('the price is the last one seen, with its date, and counts in no total', () => {
  assert.equal(isRepurposed(app), true);
  assert.equal(hasLivePrice(app), false);
  assert.equal(monthlySpend(app), 0);
  assert.equal(priceLabel(app) + priceRemark(app), `was $49/mo, last seen ${app.pricing.checkedOn}`);
  const text = altHead(app, { name: 'Moz', seoName: 'Moz', free: 4, paid: 2, checked: '2026-08-14' }).description;
  assert.ok(text.endsWith(` Moz itself was $49/mo, last seen ${app.pricing.checkedOn}.`), text);
  // Without a price only the fact is left.
  // converted by us: "about", also when the product is gone
  const pounds = { ...app, priceMonthly: 53, pricing: { ...app.pricing, convertedFrom: 'GBP' } };
  assert.equal(priceLabel(pounds), 'was about $53/mo');
  assert.equal(priceLabel({ ...pounds, productChangedOn: undefined, discontinued: 'was closed' }), 'was about $53/mo');
  assert.equal(priceClause(pounds), ' was last seen at about $53 a month');
  assert.equal(priceLabel({ ...app, priceMonthly: null }) + priceRemark({ ...app, priceMonthly: null }), 'no longer sold');
  // Other apps are untouched.
  assert.equal(priceRemark(getApp('moz-pro')), '');
  assert.equal(priceRemark({ priceMonthly: 9, salesEndedOn: '2026-12-22' }), ' for existing customers');
});

test('never a paid pick', () => {
  const rival = { ...getApp('ahrefs'), slug: 'x', competitorSlugs: ['moz-pro'], alternatives: [] };
  assert.equal(paidAlternatives(rival, [app]).length, 0);
  assert.equal(paidAlternatives(rival, [getApp('moz-pro')]).length, 1);
});

test('validator: a real day, a note, and no other closing flag', () => {
  assert.deepEqual(problems({}), []);
  assert.match(problems({ productChangedOn: '2026-02-30' })[0], /real day/);
  assert.match(problems({ statusNote: null })[0], /needs a statusNote/);
  assert.match(problems({ salesEndedOn: '2026-12-01' })[0], /does not go together/);
});

test('no entry on the list of another app has changed into something else', () => {
  const changed = new Set(allApps().filter(isRepurposed).map((a) => a.slug));
  for (const a of allApps()) assert.deepEqual((a.competitorSlugs ?? []).filter((s) => changed.has(s)), [], a.slug);
});
