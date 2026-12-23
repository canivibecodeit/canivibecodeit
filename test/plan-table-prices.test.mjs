// Prices a plan table cannot put in its two price columns: bought once, in
// another unit, or converted from another currency.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { planPriceWord } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

const page = readFileSync('src/pages/[slug].astro', 'utf8');

test('a plan bought once has its price, and no monthly one', () => {
  assert.match(page, /planPriceWord\(t\)/);
  assert.equal(planPriceWord({ name: 'Lifetime', once: 249.99 }), '$249.99 once');
  assert.equal(getApp('superwhisper').pricing.tiers.find((t) => t.name === 'Pro Lifetime').once, 249.99);
  const app = structuredClone(getApp('superwhisper'));
  app.pricing.tiers.find((t) => t.once).monthly = 5;
  assert.match(validateApp(app).join(' '), /paid once and a monthly price/);
});

test('converted prices say "about", and the text names the euro price', () => {
  assert.match(page, /const about = app\.pricing\?\.convertedFrom \? 'about ' : ''/);
  // Older entries keep the euro price in a row's notes; the page names the currency there.
  const converted = allApps().filter((a) => a.pricing?.convertedFrom === 'EUR' && /EUR$/.test(a.pricing.native) && a.pricing.tiers);
  assert.ok(converted.length >= 2);
  for (const a of converted) for (const t of a.pricing.tiers ?? []) if (t.monthly || t.annualPerMonth) assert.match(t.limits, /€\d/, `${a.slug} ${t.name}`);
});
