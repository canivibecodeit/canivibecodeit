/* /best-vibe-coding-tools (lib/vibe-tools.js, src/data/vibe-tools.json).
   Run: npm test */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getApp, VIBE_CODING_TOOL_SLUGS } from '../src/lib/apps.js';
import {
  PAGE_H1,
  codeText,
  conditions,
  creditsText,
  entryConflicts,
  firstPaid,
  freeText,
  includesText,
  pageDescription,
  pageTitle,
  planPrice,
  questions,
  toolGroups,
  toolId,
  toolProblems,
  vibeTools,
  withEntryPrices,
} from '../src/lib/vibe-tools.js';

const page = readFileSync('src/pages/best-vibe-coding-tools.astro', 'utf8');
const tools = vibeTools();
const sample = (over = {}) => ({
  name: 'Sample', slugs: [], group: 'builder', runs: ['browser'],
  free: { has: null, text: null, card: null }, plans: [], credits: { extra: null, text: null },
  code: { keep: null, text: null }, included: {}, ...over,
});

test('every tool in the file is fit to publish and agrees with its own page', () => {
  assert.ok(tools.length >= 8);
  for (const t of tools) {
    assert.deepEqual(toolProblems(t), [], t.name);
    assert.deepEqual(entryConflicts(t), [], t.name);
    if (t.icon) assert.ok(existsSync(`public/icons/${t.icon}.png`), `${t.name}: icon`);
  }
  assert.equal(new Set(tools.map(toolId)).size, tools.length, 'one anchor per tool');
});

test('the app pages that link here are the ones listed here', () => {
  assert.deepEqual([...VIBE_CODING_TOOL_SLUGS].sort(), tools.flatMap((t) => t.slugs).sort());
});

test('title and h1 keep the searched words and carry no date', () => {
  const title = pageTitle(tools.length);
  assert.match(title, /best vibe coding tools/);
  assert.match(PAGE_H1, /best vibe coding tools/);
  assert.doesNotMatch(title + PAGE_H1, /\b20\d\d\b/);
  assert.ok(title.length <= 70, title);
  assert.ok(pageDescription().length <= 200);
  assert.equal(page.match(/<h1[\s>]/g).length, 1);
});

test('the page says nothing was tested, ranks nothing and types no price', () => {
  assert.match(page, /We have not tested the tools side by side\./);
  assert.doesNotMatch(page, /\$\d|—/);
  for (const g of toolGroups()) {
    const names = g.tools.map((t) => t.name.toLowerCase());
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')), g.key);
  }
});

test('an unknown value is named as unknown, never guessed', () => {
  const t = sample();
  assert.equal(freeText(t), 'Not stated');
  assert.equal(freeText(sample({ free: { has: false } })), 'No free plan');
  assert.equal(creditsText(t), 'Not stated');
  assert.equal(codeText(t), 'Not stated');
  assert.equal(includesText(t), null);
  assert.equal(includesText({ included: { database: true, login: null, hosting: true } }), 'Database and hosting included');
  assert.equal(includesText({ included: { database: false, login: null, hosting: true } }), 'Hosting included; database not included');
  // unknown is not a yes in the conditions either
  assert.deepEqual(conditions([t]), []);
});

test('prices read the way the vendor bills them', () => {
  assert.equal(planPrice({ monthly: 25, yearly: 21 }), '$25 a month ($21 if billed yearly)');
  assert.equal(planPrice({ monthly: 20, yearly: 20 }), '$20 a month');
  assert.equal(planPrice({ monthly: null, yearly: 16 }), '$16 a month, billed yearly');
  assert.equal(planPrice({ monthly: 30, yearly: null, per: 'per workspace' }), '$30 a month per workspace');
  assert.equal(planPrice({ monthly: 100, yearly: null, from: true }), 'from $100 a month');
  assert.equal(planPrice({ monthly: null, yearly: null }), 'price on request');
  const plans = [{ name: 'Free', monthly: 0, yearly: 0 }, { name: 'Pro', monthly: 10, yearly: null }];
  assert.equal(firstPaid({ plans }).name, 'Pro');
  assert.equal(firstPaid({ plans: [] }), null);
});

test('the answers name every tool once, on one side or the other', () => {
  const a = questions(tools).find((f) => /free/.test(f.q)).a;
  for (const t of tools) if (t.free.has != null) assert.ok(a.includes(t.name), t.name);
});

/* Plans whose price is not in the app entry yet (or not under this name). The
   page prints the file's price for them. Once the entry has the plan, give it a
   `tier` in the file and take it off this list. */
const NOT_IN_ENTRY = new Set([
  'Grok Build: Plus', 'Grok Build: Premium', 'Grok Build: Super', 'Grok Build: Ultra',
  'Factory: Teams', 'Softr: Pro',
]);

test('the prices here and in the app entries agree', () => {
  const file = JSON.parse(readFileSync('src/data/vibe-tools.json', 'utf8')).tools;
  for (const t of file) {
    for (const p of t.slugs.length ? t.plans : []) {
      const id = `${t.name}: ${p.name}`;
      assert.equal(p.tier == null, NOT_IN_ENTRY.has(id), `${id}: a tier, or a place on the list`);
      if (!p.tier) continue;
      const tier = getApp(t.slugs[0]).pricing.tiers.find((x) => x.name === p.tier);
      assert.ok(tier, `${id}: the entry has no plan ${p.tier}`);
      if (tier.monthly != null) assert.equal(p.monthly, tier.monthly, id);
      if (tier.annualPerMonth != null && !p.noYearly) assert.equal(p.yearly, tier.annualPerMonth, `${id}, yearly`);
    }
  }
  // the entry's price is the one printed
  const t = { slugs: ['x'], plans: [{ name: 'Pro', tier: 'Pro', monthly: 20, yearly: 18 }, { name: 'Team', monthly: 60, yearly: null }] };
  const entry = { pricing: { tiers: [{ name: 'Pro', monthly: 25, annualPerMonth: null }] } };
  assert.deepEqual(withEntryPrices(t, entry).plans.map((p) => [p.monthly, p.yearly]), [[25, 18], [60, null]]);
  // two yearly prices from the vendor: none is printed
  const core = tools.find((x) => x.name === 'Replit').plans.find((p) => p.name === 'Core');
  assert.equal(planPrice(core), `$${core.monthly} a month`);
});

test('tools sold only through sales are not on the page', () => {
  assert.doesNotMatch(readFileSync('src/data/vibe-tools.json', 'utf8'), /tabnine|cody|blackbox/i);
});
