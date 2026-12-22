import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getApp, VIBE_CODING_TOOL_SLUGS } from '../src/lib/apps.js';
import { freePlan, listNames } from '../src/lib/plan-facts.js';

const page = readFileSync('src/pages/best-vibe-coding-tools.astro', 'utf8');

test('the vibe coding tools page types no price and no free-plan claim of its own', () => {
  const text = page.slice(0, page.indexOf('<style>'));
  assert.doesNotMatch(text, /\$\d/);
  // "free alternatives" is a link label; every other "free" comes from freePlan().
  const typed = text.split('\n').filter((l) => /note:/.test(l) && /\bfree (?:tier|plan|credits?)|cheap|\bprice|\bcredits\b|paid plan/i.test(l));
  assert.deepEqual(typed, []);
  assert.match(text, /priceLabel\(t\.app/);
});

test('free plans are read from the plan table', () => {
  assert.equal(freePlan(getApp('cursor')), 'yes');
  assert.equal(freePlan(getApp('factory')), 'yes'); // with your own AI key
  assert.equal(freePlan(getApp('blackbox-ai')), 'no'); // a $0 pay-as-you-go row
  for (const slug of VIBE_CODING_TOOL_SLUGS) assert.ok(page.includes(`slug: '${slug}'`), slug);
  // And the other way round: every card links back from its app page.
  for (const [, slug] of page.matchAll(/\{ slug: '([a-z0-9-]+)'/g)) assert.ok(VIBE_CODING_TOOL_SLUGS.has(slug), slug);
});

test('freePlan: the sentence wins over a $0 trial row, "no numeric cap" is not a no', () => {
  const app = (freeTierCaps, ...monthly) => ({ pricing: { freeTierCaps, tiers: monthly.map((m) => ({ monthly: m })) } });
  assert.equal(freePlan(app('no free tier; 14-day trial', 0, 20)), 'no');
  assert.equal(freePlan(app('no permanent free tier; one-time credits', 0, 20)), 'no');
  assert.equal(freePlan(app('no numeric cap is published', 0, 20)), 'yes');
  assert.equal(freePlan(app('3 projects', 10, 20)), null);
  assert.equal(freePlan({ pricing: {} }), null);
});

test('listNames', () => {
  assert.deepEqual([[], ['A'], ['A', 'B'], ['A', 'B', 'C']].map(listNames), ['', 'A', 'A and B', 'A, B and C']);
});
