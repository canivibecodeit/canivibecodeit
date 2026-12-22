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
  assert.equal(named.length, 83);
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

test('validator: searchName may not be the name of a pick on the alternatives page', () => {
  const pick = (name, i) => ({ ...getApp('umami-cloud').alternatives[0], name, url: `https://example.com/${i}` });
  const app = (names) => ({ ...getApp('umami-cloud'), searchName: 'Umami', alternatives: names.map(pick) });
  const flagged = (a) => validateApp(a).some((p) => p.includes('is also the name of a listed alternative'));
  assert.ok(flagged(app(['GoatCounter', 'umami', 'Rybbit'])));
  assert.ok(!flagged(app(['GoatCounter', 'Umami Kit', 'Rybbit'])));
  // Fewer than three picks: no alternatives page, nothing to confuse.
  assert.ok(!flagged(app(['GoatCounter', 'Umami'])));
  for (const slug of ['excalidraw-plus', 'umami-cloud', 'supabase-pro', 'chatwoot-cloud']) {
    assert.equal(getApp(slug).searchName, undefined, slug);
    assert.equal(altSearchName(getApp(slug)), getApp(slug).name);
  }
});

test('the alternatives page uses it for title, H1, description and list name only', () => {
  const src = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(src, /const searchLabel = altSearchName\(app\);/);
  // The full product name stays on the page near the top.
  assert.match(src, /<span class="alt-pill">\{app\.paidExtra \?\? \(app\.searchName \? app\.name : app\.slug\)\}/);
  // App pages do not read it.
  assert.doesNotMatch(readFileSync('src/pages/[slug].astro', 'utf8'), /searchName|altSearchName/);
});
