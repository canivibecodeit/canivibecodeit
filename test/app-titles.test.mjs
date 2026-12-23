/* NOT REALLY titles and descriptions (lib/app-titles.js), checked against
   every app in data/apps. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ALTERNATIVES_PAGE_MIN, allApps, getApp, sortedAlternatives } from '../src/lib/apps.js';
import { DESCRIPTION_MAX, TITLE_MAX, fitting, noVerdictDescription, noVerdictTitle } from '../src/lib/app-titles.js';

const noApps = allApps().filter((a) => a.verdict === 'no');

test('NOT REALLY titles: the query start, then the free alternatives count or "why it survives"', () => {
  const moz = getApp('moz-pro');
  assert.equal(noVerdictTitle(moz, 4), 'Can I vibecode Moz Pro? NOT REALLY · 4 free alternatives');
  assert.equal(noVerdictTitle(moz, 1), 'Can I vibecode Moz Pro? NOT REALLY · 1 free alternative');
  assert.equal(noVerdictTitle(moz, 0), 'Can I vibecode Moz Pro? NOT REALLY · why it survives');
  // A tail that would pass 70 characters is left off; the name is never cut.
  const long = { name: 'Backblaze Personal Backup Unlimited Plus Edition' };
  assert.equal(noVerdictTitle(long, 3), 'Can I vibecode Backblaze Personal Backup Unlimited Plus Edition? NOT REALLY');
});

test('every NOT REALLY title in the data fits 70 characters, or is the bare start', () => {
  assert.equal(TITLE_MAX, 70);
  const lengths = [];
  for (const app of noApps) {
    const n = sortedAlternatives(app).length;
    const t = noVerdictTitle(app, n >= ALTERNATIVES_PAGE_MIN ? n : 0);
    const start = `Can I vibecode ${app.name}? NOT REALLY`;
    assert.ok(t.startsWith(start), t);
    assert.ok(t.length <= 70 || t === start, `${app.slug}: ${t.length} ${t}`);
    assert.doesNotMatch(t, /one AI prompt|moat/);
    lengths.push(t.length);
  }
  assert.ok(Math.max(...lengths) <= 70);
});

test('NOT REALLY descriptions: price, moat tags, free alternatives count', () => {
  const moz = getApp('moz-pro');
  assert.equal(
    noVerdictDescription(moz, { priceLine: 'costs $49/mo ($588/yr)', altCount: 4, shortName: 'Moz Pro' }),
    'NOT REALLY: Moz Pro costs $49/mo ($588/yr). Why it survives vibecoding: proprietary data. 4 free alternatives to Moz Pro.'
  );
  // past 160 characters the name is not said twice, then the end gets shorter; never the price
  const long = noVerdictDescription(moz, { priceLine: `costs $49/mo, or $468 billed yearly${' x'.repeat(12)}`, altCount: 4, shortName: 'Moz Pro' });
  assert.match(long, /vibecoding: proprietary data\. 4 free alternatives\.$/);
  const longer = noVerdictDescription(moz, { priceLine: `costs $49/mo, or $468 billed yearly${' x'.repeat(40)}`, altCount: 4, shortName: 'Moz Pro' });
  assert.match(longer, /costs \$49\/mo, or \$468 billed yearly(?: x){40}\. Why it survives: proprietary data\.$/);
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

test('fitting: the first wording that is short enough, else the shortest', () => {
  const [a, b, c] = [200, 180, 170].map((n) => 'x'.repeat(n));
  assert.equal(fitting(['y', 'z']), 'y');
  assert.equal(fitting([a, 'y'.repeat(DESCRIPTION_MAX), 'z']), 'y'.repeat(DESCRIPTION_MAX));
  assert.equal(fitting([a, b, c]), c);
});

test('pricing-led pages keep their title and share title', () => {
  const src = readFileSync('src/pages/[slug].astro', 'utf8');
  assert.match(src, /const title = pricingLed\s*\? `\$\{baseName\} pricing \$\{new Date\(\)\.getFullYear\(\)\}: plans, free tier, and our verdict`/);
  assert.match(src, /socialTitle=\{pricingLed \? legacyBrandTitle : brandTitle\}/);
  assert.match(src, /const legacyBrandTitle = `Can I vibecode \$\{app\.name\}\? \$\{verdictWord\} · replace it with one AI prompt`;/);
});
