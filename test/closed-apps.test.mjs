/* A discontinued product never shows a live price: the pages say "was $24/mo"
   (lib/apps.js priceLabel), and totals leave it out. Run: npm test */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, alternativeProducts, appsWithSpend, getApp, isGone, isOnSale, isRepurposed, listRemark, monthlySpend, priceLabel, yearlySaving } from '../src/lib/apps.js';
import { altHead } from '../src/lib/alt-page.js';
import { costAnswer, pricingLed } from '../src/lib/plan-facts.js';
import { mrrDestroyed } from '../src/lib/db.js';

const gone = { discontinued: 'shut down in 2025', priceMonthly: 24 };

test('price text: past tense once the product is gone', () => {
  assert.equal(priceLabel({ priceMonthly: 24 }), '$24/mo');
  assert.equal(priceLabel({ priceMonthly: 24, discontinued: null }), '$24/mo');
  assert.equal(priceLabel(gone), 'was $24/mo');
  assert.equal(priceLabel({ ...gone, priceMonthly: 6.75 }), 'was $6.75/mo');
  assert.equal(priceLabel({ ...gone, priceMonthly: null }), 'gone');
  assert.equal(priceLabel({ priceMonthly: null }), 'no fixed price');
  assert.equal(priceLabel({ priceMonthly: 1250 }, { grouped: true }), '$1,250/mo');
});

test('alternatives page description', () => {
  const at = (app) => altHead(app, { name: 'LOVO', seoName: 'LOVO', free: 3, paid: 2, checked: '2026-08-14' }).description;
  assert.match(at(getApp('lovo')), / LOVO itself was \$24\/mo\.$/);
  assert.match(at({ ...getApp('lovo'), discontinued: undefined }), / LOVO itself costs \$24\/mo\.$/);
});

test('totals count what is still billed', () => {
  assert.equal(monthlySpend(gone), 0);
  assert.equal(monthlySpend({ priceMonthly: null }), 0);
  assert.equal(monthlySpend({ priceMonthly: 9.5 }), 9.5);
  assert.equal(mrrDestroyed([gone, { priceMonthly: 10 }, { priceMonthly: null }]), 10);
  for (const p of alternativeProducts()) {
    assert.equal(p.spendMonthly, Math.round(p.pairings.reduce((s, x) => s + (isOnSale(x.app) ? x.app.priceMonthly ?? 0 : 0), 0)), p.slug);
  }
});

test('there are discontinued apps with a price to print', () => {
  assert.ok(allApps().filter((a) => isGone(a) && a.priceMonthly != null).length >= 6);
});

/* Templates and scripts take the price text from priceLabel. The app page
   prints the raw figure in sentences of its own, each guarded there. */
test('no other template builds "$X/mo" from an app price itself', () => {
  const own = /formatUsd\([^)]*priceMonthly[^)]*\)\}\s*\/mo/;
  const files = [...globSync('src/{pages,components}/**/*.astro'), 'src/lib/alt-page.js', 'src/lib/db.js', 'scripts/generate-og.mjs'];
  assert.ok(files.length > 50);
  for (const f of files) {
    if (f === 'src/pages/[slug].astro') continue;
    assert.doesNotMatch(readFileSync(f, 'utf8'), own, f);
  }
  const page = readFileSync('src/pages/[slug].astro', 'utf8');
  assert.match(page, /const pricingLed = leadsWithPrice\(app\);/);
  const sold = { priceMonthly: 12, pricing: { freeTier: 'No free plan.' } };
  assert.equal(pricingLed(sold), true);
  assert.equal(pricingLed({ ...sold, discontinued: 'shut down' }), false);
  assert.equal(pricingLed({ ...sold, productChangedOn: '2026-08-01' }), false);
  assert.ok(allApps().filter((a) => isGone(a) || isRepurposed(a)).every((a) => !pricingLed(a)));
  assert.match(page, /const tiers = !discontinued && !repurposed &&/);
  const alt = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(alt, /saving != null && ` If none/);
  assert.match(alt, /const saving = yearlySaving\(app\)/);
});

test('the alternatives page of a closed app says in one line that it closed', () => {
  const page = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(page, /\{isGone\(app\) && <AppNotice>\{`🪦 \$\{shortName\} \$\{app\.discontinued\}\.`\}<\/AppNotice>\}/);
});

test('no saving where a new customer cannot buy: gone, sales ended, closing, replaced', () => {
  const sold = { priceMonthly: 12 };
  assert.equal(yearlySaving(sold), 144);
  for (const off of [{ discontinued: 'shut down' }, { salesEndedOn: '2026-12-22' }, { closesOn: '2027-03-01' }, { productChangedOn: '2026-12-22' }]) {
    assert.equal(isOnSale({ ...sold, ...off }), false);
    assert.equal(yearlySaving({ ...sold, ...off }), null, JSON.stringify(off));
  }
  for (const slug of ['lex', 'groove', 'timeular', 'tallymeter', 'twist', 'rytr', 'adal', 'lovo']) assert.equal(yearlySaving(getApp(slug)), null, slug);
  // Each "save" on a page or share image hangs on yearlySaving.
  const page = readFileSync('src/pages/[slug].astro', 'utf8');
  assert.match(page, /const saving = yearlySaving\(app\)/);
  assert.match(page, /\{saving != null && <span>you'd save/);
  assert.match(page, /app\.verdict === 'yes' && saving != null && !soldOnce\(app\)\s+\? ` Replacing it with one prompt saves/);
  const sage = getApp('sage-accounting');
  assert.match(costAnswer(sage), /^This page has no confirmed price for Sage Accounting today\.$/);
  assert.match(costAnswer({ ...sage, pricing: { ...sage.pricing, currency: 'GBP' } }), /has no US dollar price today\.$/);
  assert.match(readFileSync('scripts/generate-og.mjs', 'utf8'), /yearlySaving\(app\) != null\s+\? `\$\{priceLabel\(app\)\} · save/);
});

test('lists say whose price it is when new customers cannot get it', () => {
  assert.equal(listRemark(getApp('groove')), 'existing customers');
  assert.equal(listRemark(getApp('lemon-squeezy')), ''); // no price to label
  assert.equal(listRemark(getApp('notion')), '');
  assert.match(readFileSync('src/components/AppRow.astro', 'utf8'), /data-amount>\{priceText\}<\/span>\{listRemark\(app\)/);
  assert.match(readFileSync('src/components/AppRow.astro', 'utf8'), /const priceText = price\?\.text \?\? listPrice\(app, \{ short: true \}\);/);
  assert.match(readFileSync('public/js/app.js', 'utf8'), /\.c-price \[data-amount\]/);
});

test('a closed app, or one replaced by another product, never says that people still pay for it', () => {
  for (const app of allApps().filter((a) => isGone(a) || isRepurposed(a))) {
    assert.doesNotMatch(app.whyPeopleStillPay, /still pay|keep paying|cost buys|(People|Customers|Researchers|users|Teams) pay (for|because)/, app.slug);
  }
});

test('the ticker lists only what a new customer can still buy', () => {
  const ticker = readFileSync('src/components/Ticker.astro', 'utf8');
  assert.match(ticker, /apps\.filter\(\(a\) => isOnSale\(a\) && !a\.paidExtra && a\.priceMonthly != null\)/);
  assert.equal(isOnSale(getApp('lex')), false);
});

test('the number of apps next to the total counts exactly the apps in the total', () => {
  const apps = allApps();
  const counted = appsWithSpend(apps);
  assert.equal(mrrDestroyed(apps), Math.round(counted.reduce((sum, a) => sum + a.priceMonthly, 0)));
  // One app less in the list is one price less in the total.
  const cents = (list) => Math.round(list.reduce((sum, a) => sum + monthlySpend(a), 0) * 100);
  assert.equal(cents(counted), cents(apps));
  assert.ok(counted.every((a) => monthlySpend(a) > 0));
  // Existing customers still pay for Lex: in the total, so in the count, but not on the tape.
  assert.ok(counted.includes(getApp('lex')));
  const ticker = readFileSync('src/components/Ticker.astro', 'utf8');
  assert.match(ticker, /const total = mrrDestroyed\(apps\);\nconst counted = appsWithSpend\(apps\)\.length;/);
  assert.match(ticker, /= \{counted\} apps · \$\{total\.toLocaleString/);
});
