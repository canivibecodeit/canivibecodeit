/* Yearly price: twelve months rounded to the cent, shown as whole dollars or
   with cents when the monthly price has cents (lib/apps.js). Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, formatYearly, yearlySaving } from '../src/lib/apps.js';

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
