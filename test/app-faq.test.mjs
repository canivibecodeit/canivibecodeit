/* FAQ answers from reader-facing fields (lib/app-faq.js), checked against
   every app in data/apps. Run: npm test */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ALTERNATIVES_PAGE_MIN, allApps, getApp, isOpenSource, licenseKind, MOAT_TAGS, pickLicense, productSlug, sortedAlternatives } from '../src/lib/apps.js';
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
  assert.equal(costAnswer({ name: 'Thing', priceMonthly: null, pricing: null }), 'This page has no confirmed price for Thing today.');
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
  assert.equal(say([pick('A', 'free', 'proprietary-free'), pick('B', 'free', 'proprietary-free')]), 'Not among the picks on this page. The free picks listed here are closed source: A and B.');
  assert.equal(say([pick('A', 'free', 'proprietary-free')]), 'Not among the picks on this page. The free pick listed here is closed source: A.');
  // a free pick under an open licence, or a licence nobody recorded, leaves the question out
  assert.equal(say([pick('A', 'free', 'AGPL-3.0'), pick('B', 'free', 'proprietary-free')]), null);
  assert.equal(say([pick('A', 'free', 'proprietary-free'), pick('B', 'free')]), null);
  assert.equal(
    say([pick('A', 'free', 'proprietary-free')], { priorArt: [{ name: 'P', url: 'https://github.com/x/p', desc: 'a project.' }] }),
    'Not among the picks on this page. The free pick listed here is closed source: A. A project with public code to build on: P (a project).'
  );
  // a project we looked at is named with our reason, also when a licence is missing
  const out = { rejectedAlternatives: [{ name: 'P', url: 'https://github.com/x/p', desc: 'Stopped in 2024.' }] };
  assert.equal(say([pick('A', 'free')], out), 'We looked at this project with public code and left it out: P (Stopped in 2024).');
  assert.match(say([], { priorArt: [{ name: 'P', url: 'https://github.com/x/p', desc: 'a project' }] }), /^Yes: P \(a project\)\. /);
  assert.match(say([], { priorArt: [{ name: 'P', url: 'https://docs.example.com/', desc: 'an API' }] }), /^None among the tools we have checked for this page\. /);
  // public code under a licence that limits use is no "Yes", in whatever way its link is written
  const n8n = { name: 'n8n', url: 'https://github.com/n8n-io/n8n/', desc: 'a workflow engine' };
  assert.match(say([], { priorArt: [n8n, { name: 'P', url: 'https://github.com/x/p', desc: 'a project' }] }), /^Yes: P \(a project\)\. Using/);
  assert.equal(say([], { priorArt: [n8n] }), 'None under an open-source licence. The code of n8n is public, under a licence that limits how it may be used.');
});

test('open-source answer, all apps', () => {
  for (const app of allApps()) {
    const picks = sortedAlternatives(app);
    const a = openSourceAnswer(app, { picks, hasAltPage: app.alternatives.length >= ALTERNATIVES_PAGE_MIN });
    if (a == null) {
      assert.ok(!picks.some(isOpenSource) && picks.some((p) => [null, 'open'].includes(licenseKind(pickLicense(p)))), app.slug);
      continue;
    }
    assert.doesNotMatch(a, /undefined|null| {2}|no open-source licence on record/, app.slug);
    // "Yes" needs an open-source pick, or code on record as open: the product's own, or behind a hosted plan.
    const codes = [app.openCode, ...(app.alternatives ?? []).map((p) => p.openCode)].filter((o) => o && !o.part && licenseKind(o.license) === 'open');
    if (picks.length && !codes.length) assert.equal(a.startsWith('Yes'), picks.some(isOpenSource), app.slug);
    // One thing at a time: no pick with open code is called closed.
    const closed = a.match(/losed source: ([^.]*)\./)?.[1] ?? '';
    for (const p of picks.filter((x) => x.openCode)) assert.ok(!closed.includes(p.name), `${app.slug}: ${p.name}`);
    if (a.startsWith('Yes')) for (const p of picks.filter((x) => !isOpenSource(x))) assert.ok(!a.includes(`${p.name} (${p.desc})`), `${app.slug}: ${p.name}`);
    if (a.startsWith('Not among')) assert.ok(picks.every((p) => licenseKind(pickLicense(p)) !== 'open' && pickLicense(p)), app.slug);
  }
  const say = (slug) => {
    const app = getApp(slug);
    const picks = sortedAlternatives(app);
    return openSourceAnswer(app, { picks, hasAltPage: picks.length >= ALTERNATIVES_PAGE_MIN });
  };
  assert.match(say('calendly'), /left it out: Cal\.diy /);
});

test('a pick typed "free" is never counted or named as open source, whatever its licence', () => {
  const pick = (name, type, license) => ({ name, url: `https://${name.toLowerCase()}.example`, type, desc: `${name} text`, facts: { license } });
  const books = pick('LibriVox', 'free', 'public domain');
  assert.equal(isOpenSource(books), false);
  for (const l of ['MIT', 'GPLv3', 'CC0-1.0', 'proprietary-free']) assert.equal(isOpenSource(pick('Thing', 'free', l)), false, l);
  assert.equal(isOpenSource(pick('Thing', 'open-source', 'MIT')), true);
  assert.equal(isOpenSource(pick('Thing', 'open-source', 'BUSL-1.1')), false);
  const say = (picks, more = {}) => openSourceAnswer({ slug: 'x', name: 'X', ...more }, { picks, hasAltPage: false });
  // Next to a real one it is left out; alone it is neither open source nor called closed.
  assert.doesNotMatch(say([books, pick('Voice', 'open-source', 'GPL-3.0')]), /LibriVox/);
  assert.equal(say([books]), null);
  assert.equal(say([books, pick('Tally', 'free', 'proprietary-free')]), null);
  for (const app of allApps()) for (const p of app.alternatives ?? []) if (p.type === 'free') assert.equal(isOpenSource(p), false, `${app.slug}: ${p.name}`);
});

test('one product, one licence: no two pages call the same pick open and closed', () => {
  const kinds = new Map();
  for (const app of allApps()) {
    for (const p of app.alternatives ?? []) {
      const kind = licenseKind(p.facts?.license ?? null);
      if (!kind) continue;
      const slug = productSlug(p.name, p.url);
      if (kinds.has(slug)) assert.equal(kind, kinds.get(slug), `${app.slug}: ${p.name}`);
      kinds.set(slug, kind);
    }
  }
});

test('licence names: open, limited and closed', () => {
  for (const l of ['GPL', 'GPLv3', 'GPL-2.0-or-later', 'LGPL-2.1', 'AGPL-3.0; enterprise folder commercial', 'OSL-3.0', 'WTFPL', 'WTFPL variant', 'MIT', 'public domain']) assert.equal(licenseKind(l), 'open', l);
  for (const l of ['AGPL-3.0 with Commons Clause', 'BUSL-1.1 from v40; AGPL-3.0 up to v39', 'FSL-1.1-Apache-2.0', 'SSPL-1.0', 'LicenseRef-tldraw', 'Open WebUI License']) assert.equal(licenseKind(l), 'limited', l);
  assert.equal(licenseKind('proprietary-free'), 'closed');
  assert.equal(licenseKind(null), null);
  // A facts block with the licence and nothing else: open source, and no claim about setup or hosting.
  const pick = { name: 'Thing', url: 'https://thing.example', type: 'open-source', desc: 'A form plugin', facts: { license: 'GPL' } };
  assert.equal(isOpenSource(pick), true);
  const answer = openSourceAnswer({ slug: 'x', name: 'X' }, { picks: [pick], hasAltPage: false });
  assert.match(answer, /^Yes: Thing \(A form plugin\.\)/);
  assert.doesNotMatch(answer, /set ?up|hosted/i);
});
