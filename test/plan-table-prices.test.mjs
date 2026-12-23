// Prices a plan table cannot put in its two price columns: bought once, in
// another unit, or converted from another currency.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { planPriceWord, rowConverted } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

const page = readFileSync('src/pages/[slug].astro', 'utf8');

test('a plan bought once has its price, and no monthly one', () => {
  assert.match(page, /planPriceWord\(t, rowConverted\(app, t\)\)/);
  assert.equal(planPriceWord({ name: 'Lifetime', once: 249.99 }), '$249.99 once');
  assert.equal(planPriceWord({ name: 'Lifetime', once: 73.76 }, true), 'about $74 once');
  assert.equal(getApp('superwhisper').pricing.tiers.find((t) => t.name === 'Pro Lifetime').once, 249.99);
  const app = structuredClone(getApp('superwhisper'));
  app.pricing.tiers.find((t) => t.once).monthly = 5;
  assert.match(validateApp(app).join(' '), /paid once and a monthly price/);
});

test('converted prices say "about", and the text names the euro price', () => {
  // each row of the table for itself: a vendor may sell one plan in dollars, the next in euros
  assert.match(page, /usdText\(usd, usd > 0 && rowConverted\(app, t\)\)/);
  const convertedRows = (slug) => getApp(slug).pricing.tiers.filter((t) => rowConverted(getApp(slug), t)).map((t) => t.name);
  assert.deepEqual(convertedRows('languagetool'), ['Team']);
  assert.deepEqual(convertedRows('pdf-expert'), ['Essential']);
  for (const slug of ['kittl', 'quillbot', 'alfred-powerpack', 'macwhisper']) assert.ok(convertedRows(slug).length > 0, slug);
  assert.equal(convertedRows('supernotes').length, getApp('supernotes').pricing.tiers.length);
  // Older entries keep the euro price in a row's notes; the page names the currency there.
  const converted = allApps().filter((a) => a.pricing?.convertedFrom === 'EUR' && /EUR$/.test(a.pricing.native) && a.pricing.tiers);
  assert.ok(converted.length >= 2);
  for (const a of converted) for (const t of a.pricing.tiers ?? []) if (t.monthly || t.annualPerMonth) assert.match(t.limits, /€\d/, `${a.slug} ${t.name}`);
});

test('the headline is the monthly price when the plan is sold by the month', () => {
  const app = structuredClone(getApp('focusmate'));
  assert.deepEqual(validateApp(app), []);
  app.priceMonthly = app.pricing.tiers.find((t) => t.name === 'Plus').annualPerMonth;
  assert.match(validateApp(app).join(' '), /yearly-billed rate of "Plus"; use its monthly price, 12/);
});

test('the headline price stands on a row of the plan it names', () => {
  const app = structuredClone(getApp('matomo-cloud'));
  assert.deepEqual(validateApp(app), []);
  app.pricing.plan = 'Business';
  assert.deepEqual(validateApp(app), [], 'a plan sold in sizes is found by its first word');
  app.priceMonthly = 27;
  assert.match(validateApp(app).join(' '), /named "Business", but no row of that plan/);
});

test('plan texts do not describe how the price page was read', () => {
  for (const text of ['Caps were not exposed.', 'No numeric cap.', 'Shown on the live pricing page.', '5 seats at verification']) {
    const app = structuredClone(getApp('focusmate'));
    app.pricing.tiers[0].limits = text;
    assert.match(validateApp(app).join(' '), /state the fact a reader needs/, text);
  }
  const app = structuredClone(getApp('focusmate'));
  app.pricing.tiers[0].limits = '5 unverified projects; 20,000 crawled pages; 2,000 verified emails; HTML editor.';
  assert.deepEqual(validateApp(app), []);
});
