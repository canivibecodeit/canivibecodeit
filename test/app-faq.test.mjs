/* FAQ answers from reader-facing fields (lib/app-faq.js), checked against
   every app in data/apps. Run: npm test */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ALTERNATIVES_PAGE_MIN, allApps, getApp, MOAT_TAGS, sortedAlternatives } from '../src/lib/apps.js';
import { moatWords, noVerdictAnswer, openSourceAnswer, verdictSentence } from '../src/lib/app-faq.js';
import { costAnswer } from '../src/lib/plan-facts.js';

const noApps = allApps().filter((a) => a.verdict === 'no');

test('every NOT REALLY app gets a real first FAQ answer', () => {
  assert.ok(noApps.length > 400);
  for (const app of noApps) {
    const a = noVerdictAnswer(app);
    assert.ok(a, `${app.slug}: answer missing`);
    assert.ok(a.startsWith(`No. AI cannot fully replace ${app.name} today, because its value `), `${app.slug}: ${a}`);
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
    assert.ok(a && a.startsWith('No. AI cannot fully replace '));
  }
});

test('moat note fallback, and nothing when neither field is there', () => {
  const base = { name: 'Thing', whyPeopleStillPay: '', moatNotes: 'proprietary data and network effects.' };
  assert.equal(
    noVerdictAnswer(base),
    'No. AI cannot fully replace Thing today. What keeps it alive: proprietary data and network effects. See the honest breakdown above.'
  );
  assert.equal(
    noVerdictAnswer({ ...base, moatNotes: 'Licensing is the barrier.' }),
    'No. AI cannot fully replace Thing today. Licensing is the barrier. See the honest breakdown above.'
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

test('verdict sentence: one pattern per verdict, past tense for products that are gone', () => {
  const app = { name: 'Thing', moatTags: ['proprietary-data', 'scale-infra', 'integrations'] };
  assert.equal(
    verdictSentence({ ...app, verdict: 'no' }),
    'No. AI cannot fully replace Thing today, because its value lies in proprietary data, large-scale infrastructure and maintained integrations.'
  );
  assert.equal(
    verdictSentence({ ...app, moatTags: ['hardware'], verdict: 'no', discontinued: 'shut down' }),
    'No. AI cannot fully replace Thing today, because its value lay in hardware.'
  );
  assert.equal(
    verdictSentence({ ...app, moatTags: ['execution-polish'], verdict: 'kinda' }),
    'Partly. An AI coding agent can rebuild the core of Thing in a weekend with the prompt on this page. The original also relies on product polish.'
  );
  assert.match(verdictSentence({ ...app, verdict: 'yes' }), /^Yes\. An AI coding agent .* can build a usable personal replacement for Thing /);
});

test('verdict sentence, all apps: every moat has words, nothing empty or doubled', () => {
  for (const tag of Object.keys(MOAT_TAGS)) assert.ok(moatWords({ moatTags: [tag] }), tag);
  for (const app of allApps()) {
    const s = verdictSentence(app);
    assert.ok(s.includes(app.name), app.slug);
    assert.match(s, { yes: /^Yes\. /, kinda: /^Partly\. /, no: /^No\. / }[app.verdict], app.slug);
    assert.doesNotMatch(s, /undefined|null|\.\.| [,.;:]| {2}|: *\.| in ,| on \./, `${app.slug}: ${s}`);
    assert.match(s, /[^.]\.$/);
    assert.doesNotMatch(s.replace(app.name, ''), /, not |\bbut\b/, app.slug);
  }
});

test('open-source answer: "Yes" only with an open-source pick, "closed source" only on record', () => {
  const pick = (name, type, license) => ({ name, type, desc: `${name} text.`, facts: license ? { license } : undefined });
  const app = { slug: 'thing', name: 'Thing', priorArt: [] };
  const say = (picks, more = {}) => openSourceAnswer({ ...app, ...more }, { picks, hasAltPage: picks.length > 2 });
  assert.equal(
    say([pick('A', 'free', 'proprietary-free'), pick('B', 'open-source', 'MIT'), pick('C', 'free')]),
    'Yes: B (B text.) All 3 curated free alternatives are at canivibecodeit.com/thing/alternatives. The prompt is for when you want it exactly your way.'
  );
  assert.equal(say([pick('A', 'free', 'proprietary-free'), pick('B', 'free', 'proprietary-free')]), 'Not on this page. The free picks listed here are closed source: A and B.');
  assert.equal(say([pick('A', 'free', 'proprietary-free')]), 'Not on this page. The free pick listed here is closed source: A.');
  assert.equal(say([pick('A', 'free', 'proprietary-free'), pick('B', 'free')]), 'Not on this page. The free picks listed here are free to use, with no open-source licence on record: A and B.');
  assert.equal(say([pick('A', 'free', 'AGPL-3.0'), pick('B', 'free')]), 'None of the free picks on this page is listed as open source. Licences on record: A (AGPL-3.0).');
  assert.match(say([], { priorArt: [{ name: 'P', url: 'https://github.com/x/p', desc: 'a project' }] }), /^Yes: P \(a project\)\. /);
  assert.match(say([], { priorArt: [{ name: 'P', url: 'https://docs.example.com/', desc: 'an API' }] }), /^No mature open-source alternative /);
});

test('open-source answer, all apps', () => {
  for (const app of allApps()) {
    const picks = sortedAlternatives(app);
    const a = openSourceAnswer(app, { picks, hasAltPage: app.alternatives.length >= ALTERNATIVES_PAGE_MIN });
    assert.doesNotMatch(a, /undefined|null| {2}/, app.slug);
    if (picks.length) assert.equal(a.startsWith('Yes: '), picks.some((p) => p.type === 'open-source'), app.slug);
    if (a.startsWith('Yes: ')) for (const p of picks.filter((x) => x.type === 'free')) assert.ok(!a.includes(`${p.name} (${p.desc})`), `${app.slug}: ${p.name}`);
  }
});
