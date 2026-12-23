/* Picks are ordered by stars; one that does only a part of what the page
   reviews (partialFit) comes after the full fits. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allApps, getApp, sortedAlternatives } from '../src/lib/apps.js';
import { validateApp } from '../src/lib/validate-app.js';

const order = (...alternatives) => sortedAlternatives({ alternatives }).map((a) => a.name).join(' ');

test('stars decide, a partial fit comes after the full fits', () => {
  assert.equal(order({ name: 'a', stars: 1 }, { name: 'b', stars: null }, { name: 'c', stars: 9 }), 'c a b');
  assert.equal(order({ name: 'a', stars: 1 }, { name: 'b', stars: null }, { name: 'c', stars: 9, partialFit: true }), 'a b c');
  assert.equal(order({ name: 'a', stars: 1, partialFit: true }, { name: 'c', stars: 9, partialFit: true }), 'c a');
});

test('partialFit is true or left off', () => {
  const app = getApp('xmind');
  const problems = (partialFit) => validateApp({ ...app, alternatives: app.alternatives.map((a, i) => (i ? a : { ...a, partialFit })) });
  assert.deepEqual(problems(true), []);
  for (const v of [false, 'yes', null]) assert.ok(problems(v).some((p) => p.includes('partialFit')), String(v));
});

test('directory: a page never has only partial fits, and none stands before a full fit', () => {
  for (const app of allApps()) {
    const flags = sortedAlternatives(app).map((a) => a.partialFit === true);
    if (!flags.includes(true)) continue;
    assert.equal(flags[0], false, app.slug);
    assert.equal(flags.lastIndexOf(false) < flags.indexOf(true), true, app.slug);
  }
  for (const slug of ['mindmeister', 'mindnode', 'xmind']) assert.equal(sortedAlternatives(getApp(slug)).at(-1).name, 'AFFiNE', slug);
});
