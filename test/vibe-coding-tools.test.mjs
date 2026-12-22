import test from 'node:test';
import assert from 'node:assert/strict';
import { getApp } from '../src/lib/apps.js';
import { freePlan, listNames } from '../src/lib/plan-facts.js';

test('free plans are read from the plan table', () => {
  assert.equal(freePlan(getApp('cursor')), 'yes');
  assert.equal(freePlan(getApp('factory')), 'yes'); // with your own AI key
  assert.equal(freePlan(getApp('blackbox-ai')), 'no'); // a $0 pay-as-you-go row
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
