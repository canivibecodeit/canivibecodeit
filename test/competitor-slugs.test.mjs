/* competitorSlugs: optional list of direct competitors in the directory
   (lib/validate-app.js). Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { COMPETITORS_MAX, validateApp, validateDirectory } from '../src/lib/validate-app.js';

const base = getApp('moz-pro');
const has = (problems, word) => problems.some((p) => p.includes(word));

test('optional: entries without it pass', () => {
  assert.deepEqual(validateApp({ ...base, competitorSlugs: undefined }), []);
  assert.deepEqual(validateApp({ ...base, competitorSlugs: [] }), []);
  assert.deepEqual(validateApp({ ...base, competitorSlugs: ['semrush', 'ahrefs'] }), []);
});

test('shape: slugs only, no self-reference, no duplicates, at most 10', () => {
  assert.equal(COMPETITORS_MAX, 10);
  assert.ok(has(validateApp({ ...base, competitorSlugs: 'semrush' }), 'competitorSlugs'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: ['Semrush'] }), 'competitorSlugs'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: [null] }), 'competitorSlugs'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: ['moz-pro'] }), 'itself'));
  assert.ok(has(validateApp({ ...base, competitorSlugs: ['semrush', 'semrush'] }), 'duplicates'));
  const eleven = Array.from({ length: 11 }, (_, i) => `app-${i}`);
  assert.ok(has(validateApp({ ...base, competitorSlugs: eleven }), 'at most 10'));
  assert.deepEqual(validateApp({ ...base, competitorSlugs: eleven.slice(0, 10) }), []);
});

test('every slug must be an app in the directory', () => {
  const apps = allApps();
  assert.deepEqual(validateDirectory(apps), []);
  const withBad = [...apps.filter((a) => a.slug !== 'moz-pro'), { ...base, competitorSlugs: ['semrush', 'no-such-app'] }];
  assert.deepEqual(validateDirectory(withBad), ['moz-pro: competitorSlugs entry "no-such-app" is not an app in the directory']);
});

test('the directory data: 192 apps carry competitorSlugs, 1,429 links', () => {
  const withList = allApps().filter((a) => a.competitorSlugs !== undefined);
  assert.equal(withList.length, 192);
  assert.equal(withList.reduce((n, a) => n + a.competitorSlugs.length, 0), 1429);
  for (const a of withList) assert.deepEqual(validateApp(a), [], a.slug);
});
