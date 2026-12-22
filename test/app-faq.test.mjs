/* FAQ answers from reader-facing fields (lib/app-faq.js), checked against
   every app in data/apps. Run: npm test */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import { noVerdictAnswer } from '../src/lib/app-faq.js';
import { costAnswer } from '../src/lib/plan-facts.js';

const noApps = allApps().filter((a) => a.verdict === 'no');

test('every NOT REALLY app gets a real first FAQ answer', () => {
  assert.ok(noApps.length > 400);
  for (const app of noApps) {
    const a = noVerdictAnswer(app);
    assert.ok(a, `${app.slug}: answer missing`);
    assert.match(a, /^Not really\. /);
    assert.doesNotMatch(a, /recheck|before merge/i, `${app.slug}: editor note leaked`);
    assert.doesNotMatch(a, /:\s*\./, `${app.slug}: hollow answer`);
    assert.ok(a.includes(app.whyPeopleStillPay.trim()), `${app.slug}: built from whyPeopleStillPay`);
  }
});

test('the answer never reads the internal notes field', () => {
  const app = { ...getApp('moz-pro'), notes: 'SENTINEL one. SENTINEL two.' };
  assert.doesNotMatch(noVerdictAnswer(app), /SENTINEL/);
});

test('apps with notes: null are safe on a NOT REALLY verdict', () => {
  for (const slug of ['instatus', 'scantoexcel']) {
    const app = getApp(slug);
    assert.equal(app.notes, null);
    const a = noVerdictAnswer({ ...app, verdict: 'no' });
    assert.ok(a && a.startsWith('Not really.'));
  }
});

test('moat note fallback, and nothing when neither field is there', () => {
  const base = { name: 'Thing', whyPeopleStillPay: '', moatNotes: 'proprietary data and network effects.' };
  assert.equal(
    noVerdictAnswer(base),
    "Not really. Thing's value is not the code: proprietary data and network effects. See the honest breakdown above."
  );
  assert.equal(
    noVerdictAnswer({ ...base, moatNotes: 'Licensing is the barrier.' }),
    "Not really. Thing's value is not the code. Licensing is the barrier. See the honest breakdown above."
  );
  assert.equal(noVerdictAnswer({ name: 'Thing', whyPeopleStillPay: '  ', moatNotes: null }), null);
  assert.equal(noVerdictAnswer({ name: 'Thing' }), null);
});

test('no template reads the internal notes field', () => {
  const roots = ['src/pages', 'src/components', 'src/layouts'];
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(astro|js|mjs)$/.test(f)) files.push(p);
    }
  };
  roots.forEach(walk);
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /\b(app|a|r|item|entry)\.notes\b/, `${f} reads notes`);
  }
});

test('no template reads pricing.notes either', () => {
  const roots = ['src/pages', 'src/components', 'src/layouts'];
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(astro|js|mjs)$/.test(f)) files.push(p);
    }
  };
  roots.forEach(walk);
  for (const f of files) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /pricing\??\.notes/, `${f} reads pricing.notes`);
  }
  // The cost answer for an app without a fixed price is the plain sentence.
  assert.equal(costAnswer({ name: 'Thing', priceMonthly: null, pricing: null }), "Thing's pricing is usage-based or varies by plan.");
});
