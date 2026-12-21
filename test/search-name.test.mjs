/* searchName: the shorter name the alternatives page leads with
   (lib/alt-page.js, lib/validate-app.js). Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { altSearchName } from '../src/lib/alt-page.js';
import { validateApp } from '../src/lib/validate-app.js';

test('searchName in the data: valid, and at most as long as the display name', () => {
  const named = allApps().filter((a) => a.searchName !== undefined);
  assert.equal(named.length, 87);
  for (const a of named) {
    assert.deepEqual(validateApp(a), [], a.slug);
    assert.ok(a.searchName.length <= a.name.length, a.slug);
    assert.equal(altSearchName(a), a.searchName);
  }
  // One entry's searchName equals its display name (gather-town).
  assert.deepEqual(named.filter((a) => a.searchName === a.name).map((a) => a.slug), ['gather-town']);
  assert.equal(altSearchName(getApp('moz-pro')), 'Moz');
  assert.equal(altSearchName(getApp('quickbooks-online')), 'QuickBooks');
});

test('without searchName the page name is the display name (first of a pair)', () => {
  assert.equal(altSearchName({ name: 'Senja / Testimonial.to' }), 'Senja');
  assert.equal(altSearchName({ name: 'Notion' }), 'Notion');
});

test('validator: searchName is optional, a trimmed string up to 40 characters', () => {
  const base = getApp('notion');
  assert.deepEqual(validateApp(base), []);
  for (const bad of ['', ' Moz', 'Moz ', 'x'.repeat(41), 3, null, ['Moz']]) {
    assert.ok(validateApp({ ...base, searchName: bad }).some((p) => p.includes('searchName')), JSON.stringify(bad));
  }
  assert.deepEqual(validateApp({ ...base, searchName: 'Notion AI' }), []);
});

test('the alternatives page uses it for title, H1, description and list name only', () => {
  const src = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(src, /const searchLabel = altSearchName\(app\);/);
  // The full product name stays on the page near the top.
  assert.match(src, /<span class="alt-pill">\{app\.searchName \? app\.name : app\.slug\}/);
  // App pages do not read it.
  assert.doesNotMatch(readFileSync('src/pages/[slug].astro', 'utf8'), /searchName|altSearchName/);
});
