/* NOT REALLY titles and descriptions (lib/app-titles.js), checked against
   every app in data/apps. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ALTERNATIVES_PAGE_MIN, allApps, getApp, sortedAlternatives } from '../src/lib/apps.js';
import { moatLabels, noVerdictDescription, noVerdictTitle } from '../src/lib/app-titles.js';

const noApps = allApps().filter((a) => a.verdict === 'no');

test('NOT REALLY titles keep the query start and carry facts only', () => {
  for (const app of noApps) {
    const n = sortedAlternatives(app).length;
    const t = noVerdictTitle(app, n >= ALTERNATIVES_PAGE_MIN ? n : 0);
    assert.ok(t.startsWith(`Can I vibecode ${app.name}? NOT REALLY`), t);
    assert.doesNotMatch(t, /one AI prompt/);
    assert.equal(t.includes(`+ ${n} free alternatives`), n >= ALTERNATIVES_PAGE_MIN, t);
    for (const label of moatLabels(app).slice(0, 2)) assert.ok(t.includes(label), t);
  }
  const moz = getApp('moz-pro');
  assert.equal(noVerdictTitle(moz, 4), 'Can I vibecode Moz Pro? NOT REALLY · moat: proprietary data + 4 free alternatives');
  assert.equal(noVerdictTitle(moz, 0), 'Can I vibecode Moz Pro? NOT REALLY · moat: proprietary data');
  assert.equal(noVerdictTitle({ ...moz, moatTags: [] }, 4), 'Can I vibecode Moz Pro? NOT REALLY · 4 free alternatives');
  assert.equal(noVerdictTitle({ ...moz, moatTags: [] }, 0), 'Can I vibecode Moz Pro? NOT REALLY');
  assert.equal(
    noVerdictTitle({ ...moz, moatTags: ['network-effects', 'switching-costs', 'integrations'] }, 0),
    'Can I vibecode Moz Pro? NOT REALLY · moat: network effects, switching costs'
  );
});

test('NOT REALLY descriptions: price, moat tags, free alternatives count', () => {
  const moz = getApp('moz-pro');
  assert.equal(
    noVerdictDescription(moz, { priceLine: 'costs $49/mo ($588/yr)', altCount: 4, shortName: 'Moz Pro' }),
    'NOT REALLY: Moz Pro costs $49/mo ($588/yr). Why it survives vibecoding: proprietary data. 4 free alternatives to Moz Pro.'
  );
  assert.equal(
    noVerdictDescription({ ...moz, moatTags: ['brand-trust', 'integrations', 'switching-costs'] }, { priceLine: 'has usage-based pricing', altCount: 1 }),
    'NOT REALLY: Moz Pro has usage-based pricing. Why it survives vibecoding: brand & trust, integrations and switching costs. 1 free alternative to Moz Pro.'
  );
  assert.equal(
    noVerdictDescription({ ...moz, moatTags: [] }, { priceLine: 'costs $1/mo ($12/yr)', altCount: 0 }),
    "NOT REALLY: Moz Pro costs $1/mo ($12/yr). Here's why it survives vibecoding."
  );
  for (const app of noApps) {
    const d = noVerdictDescription(app, { priceLine: 'costs $1/mo ($12/yr)', altCount: sortedAlternatives(app).length });
    assert.doesNotMatch(d, /one AI prompt|recheck/i);
    assert.ok(d.length <= 220, `${app.slug}: ${d.length}`);
  }
});

test('pricing-led pilot pages keep their title and share title', () => {
  const src = readFileSync('src/pages/[slug].astro', 'utf8');
  assert.match(src, /const title = pricingLed\s*\? `\$\{baseName\} pricing \$\{new Date\(\)\.getFullYear\(\)\}: plans, free tier, and our verdict`/);
  assert.match(src, /socialTitle=\{pricingLed \? legacyBrandTitle : brandTitle\}/);
  assert.match(src, /const legacyBrandTitle = `Can I vibecode \$\{app\.name\}\? \$\{verdictWord\} · replace it with one AI prompt`;/);
});
