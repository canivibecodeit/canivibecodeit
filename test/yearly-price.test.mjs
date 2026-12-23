/* Yearly price: twelve months rounded to the cent, shown as whole dollars or
   with cents when the monthly price has cents (lib/apps.js). Run: npm test */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, formatUnitUsd, formatUsd, formatYearly, getApp, yearlySaving } from '../src/lib/apps.js';
import { costAnswer, yearlySteps } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

test('rounded figures, no floating-point noise', () => {
  assert.equal(yearlySaving({ priceMonthly: 14.95 }), 179.4);
  assert.equal(yearlySaving({ priceMonthly: 0.83 }), 9.96);
  assert.equal(yearlySaving({ priceMonthly: 49 }), 588);
  assert.equal(yearlySaving({ priceMonthly: null }), null);
  assert.equal(formatYearly({ priceMonthly: 14.95 }), '179.40');
  assert.equal(formatYearly({ priceMonthly: 49 }), '588');
  assert.equal(formatYearly({ priceMonthly: 100 }), '1200');
  assert.equal(formatYearly({ priceMonthly: 100 }, { grouped: true }), '1,200');
  assert.equal(formatYearly({ priceMonthly: 91.12 }, { grouped: true }), '1,093.44');
  assert.equal(formatYearly({ priceMonthly: null }), null);
});

test('every app: at most two decimals, and whole dollars stay whole', () => {
  for (const app of allApps()) {
    if (app.priceMonthly == null) continue;
    const text = formatYearly(app, { grouped: true });
    assert.match(text, /^\d{1,3}(,\d{3})*(\.\d{2})?$/, `${app.slug}: ${text}`);
    if (Number.isInteger(app.priceMonthly)) assert.equal(text, (app.priceMonthly * 12).toLocaleString('en-US'));
  }
});

test('the pages print the formatted figure, never the raw product', () => {
  for (const f of ['src/pages/[slug].astro', 'src/pages/[slug]/alternatives.astro']) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /\$\{saving\}|saving\??\.toLocaleString/, f);
  }
});

test('a price prints whole dollars as they are, and cents always with two decimals', () => {
  assert.equal(formatUsd(12.5), '12.50');
  assert.equal(formatUsd(0.83), '0.83');
  assert.equal(formatUsd(14.95 * 3), '44.85');
  assert.equal(formatUsd(139), '139');
  assert.equal(formatUsd(0), '0');
  assert.equal(formatUsd(2300), '2300');
  assert.equal(formatUsd(2300, { grouped: true }), '2,300');
  assert.equal(formatUsd(1093.4, { grouped: true }), '1,093.40');
  // Every price in the data keeps its value, and whole dollars their text.
  for (const { slug, priceMonthly: p } of allApps()) {
    if (p == null) continue;
    assert.match(formatUsd(p), /^\d+(\.\d{2})?$/, slug);
    assert.equal(Number(formatUsd(p)), p, slug);
    if (Number.isInteger(p)) assert.equal(formatUsd(p), String(p));
  }
});

test('price history: the stored figure is never rounded', () => {
  assert.equal(formatUnitUsd(0.106), '0.106');
  assert.equal(formatUnitUsd(0.222), '0.222');
  assert.equal(formatUnitUsd(0.14), '0.14');
  assert.equal(formatUnitUsd(12.5), '12.50');
  assert.equal(formatUnitUsd(25), '25');
  assert.deepEqual(getApp('neon').pricing.priceChanges.map((c) => [c.fromUsd, c.toUsd].map(formatUnitUsd)), [['0.14', '0.106'], ['0.26', '0.222']]);
  for (const { slug, pricing } of allApps()) {
    for (const c of pricing.priceChanges ?? []) {
      for (const v of [c.fromUsd, c.toUsd]) if (v != null) assert.equal(Number(formatUnitUsd(v)), v, slug);
    }
  }
  const page = readFileSync('src/pages/[slug].astro', 'utf8');
  assert.match(page, /formatUnitUsd\(c\.fromUsd\)/);
  assert.match(page, /formatUnitUsd\(c\.toUsd\)/);
});

test('plan tables: yearly totals divided by twelve still show cents', () => {
  assert.equal(formatUsd(80.8333333333), '80.83');
  assert.equal(formatUsd(3.3325), '3.33');
});

test('no template, client script or share image prints a price without the formatter', () => {
  const files = [
    ...globSync('src/{pages,components,lib}/**/*.{astro,js}'),
    ...globSync('public/js/*.js'),
    'scripts/generate-og.mjs',
  ];
  assert.ok(files.length > 50);
  const raw = /\$\{?(?:\w+\.)*(?:priceMonthly|fromUsd|toUsd)(?:\.toLocaleString\([^)]*\))?\}/;
  for (const f of files) assert.doesNotMatch(readFileSync(f, 'utf8'), raw, f);
  assert.match('$${app.priceMonthly}/mo', raw);
  assert.match('>${app.priceMonthly}/mo', raw);
});

test('a yearly plan sold in steps has one price for the step, never one per user', () => {
  for (const [slug, standard, premium] of [['jira', '$950', '$1,950'], ['confluence', '$720', '$1,400']]) {
    const app = getApp(slug);
    const row = (name) => app.pricing.tiers.find((t) => t.name === name);
    assert.equal(yearlySteps(row('Standard')), `${standard} a year for 1 to 10 users`);
    assert.equal(yearlySteps(row('Premium')), `${premium} a year for 1 to 10 users`);
    assert.match(costAnswer(app), new RegExp(`per user a month.*, or \\${standard} a year for 1 to 10 users`));
    assert.doesNotMatch(costAnswer(app), /billed yearly/);
  }
  assert.equal(yearlySteps({ name: 'Pro', monthly: 5, annualPerMonth: 4 }), null);
  const app = structuredClone(getApp('jira'));
  const problems = () => validateApp(app).filter((p) => p.includes('yearlyTotal'));
  assert.deepEqual(problems(), []);
  app.pricing.tiers[1].annualPerMonth = 7.92;
  assert.equal(problems().length, 1);
  Object.assign(app.pricing.tiers[1], { annualPerMonth: null, yearlyTotal: { price: 950 } });
  assert.equal(problems().length, 1);
});
