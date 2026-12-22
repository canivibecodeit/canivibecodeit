/* The /compare/<a>-vs-<b> pages (lib/compare.js, lib/validate-compare.js):
   the data, the gate that decides whether a page exists, and the sentences.
   Run: npm test */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp } from '../src/lib/apps.js';
import {
  allPairs, comparisonLinks, conditions, confirmed, differences, findPair, freePicks, isLive, livePairs,
  movingLines, pairHead, pairLabel, pairLastChecked, pairNames, pairPath, pairSlug, pickSentence, rebuildLines,
} from '../src/lib/compare.js';
import { validatePair } from '../src/lib/validate-compare.js';

const slugs = new Set(allApps().map((a) => a.slug));
const files = readdirSync('data/compare').filter((f) => f.endsWith('.json'));
const read = (f) => JSON.parse(readFileSync(`data/compare/${f}`, 'utf8'));
const check = (pair, file = `${pair.a}-vs-${pair.b}.json`) => validatePair(pair, { file, slugs });

const ans = (value) => ({ value, url: 'https://example.com/help', checkedOn: '2026-12-20' });
const make = (over = {}) => ({
  a: 'clickup',
  b: 'jira',
  questions: Array.from({ length: 7 }, (_, i) => ({ question: `Question ${i + 1}?`, a: ans(`yes ${i}`), b: ans(`no ${i}`) })),
  chooseA: [{ condition: 'you want one', questions: [1] }],
  chooseB: [{ condition: 'you want the other', questions: [2] }],
  limits: { a: [], b: [] },
  moving: { aToB: ans('Import from a CSV file'), bToA: null },
  ...over,
});
const sold = (slug, tiersCheckedOn = '2026-12-10', over = {}) => ({ slug, name: slug, pricing: { tiers: [{ name: 'Pro', monthly: 5 }], tiersCheckedOn }, ...over });

test('every pair file is valid and each pair is there once', () => {
  assert.ok(files.length > 0);
  for (const f of files) assert.deepEqual(check(read(f), f), [], f);
  const keys = files.map((f) => [read(f).a, read(f).b].sort().join('|'));
  assert.equal(new Set(keys).size, keys.length);
});

test('validator: the made-up pair passes, planted mistakes do not', () => {
  assert.deepEqual(check(make()), []);
  const q = (over) => [{ question: 'Question 1?', a: ans('x'), b: ans('y'), ...over }, ...make().questions.slice(1)];
  const planted = {
    'unknown key': { note: 'x' },
    'not an app': { a: 'aaa-no-such-app' },
    alphabet: { a: 'jira', b: 'clickup' },
    'quote in an answer': { questions: q({ a: { ...ans('x'), quote: 'y' } }) },
    'no source': { questions: q({ a: { value: 'x', checkedOn: '2026-12-20' } }) },
    'http source': { questions: q({ a: { ...ans('x'), url: 'http://example.com' } }) },
    'no date': { questions: q({ a: { value: 'x', url: 'https://example.com' } }) },
    'impossible date': { questions: q({ a: { ...ans('x'), checkedOn: '2026-13-40' } }) },
    'words about the check': { questions: q({ a: ans('Could not be read today') }) },
    'missing answer': { questions: q({ a: undefined }) },
    'no question mark': { questions: q({ question: 'Question 1' }) },
    'two equal answers': { questions: q({ b: ans('x') }) },
    'same, but one side open': { questions: q({ b: null, difference: false }) },
    'condition on an open answer': { questions: q({ a: null }) },
    'condition on no question': { chooseA: [{ condition: 'you want one', questions: [99] }] },
    'condition as a sentence': { chooseA: [{ condition: 'You want one.', questions: [1] }] },
    'no conditions': { chooseB: [] },
    'empty limit': { limits: { a: [null], b: [] } },
    'euro side': { pricedInEuros: ['c'] },
  };
  for (const [name, over] of Object.entries(planted)) assert.ok(check(make(over)).length > 0, name);
  assert.ok(check(make(), 'jira-vs-clickup.json').length > 0);
  // "your data" is about the product, "our data" is about us.
  assert.deepEqual(check(make({ questions: q({ question: 'Can you export your data?' }) })), []);
  assert.ok(check(make({ questions: q({ a: ans('Not in our data') }) })).length > 0);
});

test('gate: six differences, both plan tables recent, both apps sold', () => {
  const apps = (a = {}, b = {}) => (s) => (s === 'clickup' ? sold(s, '2026-12-10', a) : sold(s, '2026-12-01', b));
  const pair = make();
  assert.equal(isLive(pair, { app: apps() }), true);
  const open = (n) => make({ questions: pair.questions.map((q, i) => (i < n ? { ...q, b: null } : q)) });
  assert.equal(isLive(open(1), { app: apps() }), true);
  assert.equal(isLive(open(2), { app: apps() }), false);
  // Confirmed for both, but the same answer: no difference.
  const same = (n) => make({ questions: pair.questions.map((q, i) => (i < n ? { ...q, difference: false } : q)) });
  assert.equal(isLive(same(1), { app: apps() }), true);
  assert.equal(isLive(same(2), { app: apps() }), false);
  // However recent the plan tables are, these two pairs have too few.
  const fresh = (s) => ({ ...getApp(s), pricing: { ...getApp(s).pricing, tiersCheckedOn: '2027-01-01' } });
  const off = allPairs().filter((p) => !isLive(p, { app: fresh })).map(pairSlug);
  assert.deepEqual(off, ['microsoft-teams-essentials-vs-zoom-pro', 'semrush-vs-spyfu']);
  const tiers = [{ name: 'Pro', monthly: 5 }];
  assert.equal(isLive(pair, { app: apps({}, { pricing: { tiers, tiersCheckedOn: '2026-11-30' } }) }), false);
  assert.equal(isLive(pair, { app: apps({}, { pricing: { tiers } }) }), false);
  assert.equal(isLive(pair, { app: apps({}, { pricing: { tiers: [], tiersCheckedOn: '2026-12-10' } }) }), false);
  assert.equal(isLive(pair, { app: () => undefined }), false);
  const closed = allApps().find((a) => a.discontinued);
  assert.equal(isLive(pair, { app: apps({ discontinued: closed.discontinued }) }), false);
});

test('one address per pair: the other order is found as reversed, a pair off the gate not at all', () => {
  const live = livePairs();
  for (const p of live) {
    assert.deepEqual(findPair(pairSlug(p)), { pair: p, reversed: false });
    assert.deepEqual(findPair(`${p.b}-vs-${p.a}`), { pair: p, reversed: true });
    assert.ok(comparisonLinks(p.a).some((l) => l.href === pairPath(p)));
    assert.ok(comparisonLinks(p.b).some((l) => l.href === pairPath(p)));
    assert.match(pairLastChecked(p), /^\d{4}-\d{2}-\d{2}$/);
  }
  for (const p of allPairs().filter((x) => !live.includes(x))) {
    assert.equal(findPair(pairSlug(p)), null, pairSlug(p));
    assert.ok(!comparisonLinks(p.a).some((l) => l.href === pairPath(p)));
  }
  assert.equal(findPair('no-such-vs-pair'), null);
});

test('titles: the two names, the number of differences, 70 characters at most', () => {
  for (const p of allPairs()) {
    const { title, h1, description } = pairHead(p);
    assert.equal(title, `${pairLabel(p)}: ${differences(p).length} differences, checked`);
    assert.ok(title.length <= 70, title);
    assert.ok(differences(p).length > 1, title);
    assert.doesNotMatch(`${title} ${h1} ${description}`, /\bbest\b|\b20\d\d\b/i);
  }
});

test('an answer that is not confirmed is never counted, nor one marked the same', () => {
  const pair = make();
  pair.questions[0].b = null;
  pair.questions[1].difference = false;
  assert.equal(confirmed(pair).length, 6);
  assert.equal(differences(pair).length, 5);
  for (const p of allPairs()) assert.ok(differences(p).every((q) => q.a && q.b));
});

test('a condition says so when the other app is not confirmed', () => {
  const pair = make();
  pair.questions[0].b = null;
  assert.deepEqual(conditions(pair, 'a'), [{ text: 'you want one', open: true }]);
  assert.equal(pickSentence(pair), 'Pick ClickUp if you want one (not confirmed for Jira); pick Jira if you want the other.');
  // A condition confirmed for both comes first.
  pair.chooseA.push({ condition: 'you want a third', questions: [3] });
  assert.equal(pickSentence(pair), 'Pick ClickUp if you want a third; pick Jira if you want the other.');
  for (const p of allPairs()) {
    const n = pairNames(p);
    const s = pickSentence(p);
    assert.ok(s.startsWith(`Pick ${n.a} if `) && s.includes(`; pick ${n.b} if `) && s.endsWith('.'), s);
  }
});

test('moving and rebuilding: both directions, the verdict points to the app page', () => {
  const m = movingLines(make());
  assert.deepEqual(m.lines.map((l) => l.text), ['Import from a CSV file.', 'not confirmed.']);
  assert.equal(m.known, true);
  assert.equal(movingLines(make({ moving: { aToB: null, bToA: null } })).known, false);
  for (const p of allPairs()) for (const l of rebuildLines(p)) assert.doesNotMatch(l.text, /on this page/, p.a);
});

test('free picks: from the two lists, each once, never an edition of the two apps', () => {
  for (const p of allPairs()) {
    const picks = freePicks(p);
    assert.ok(picks.length <= 6);
    assert.equal(new Set(picks.map((x) => x.pick.url)).size, picks.length, pairSlug(p));
    const inA = new Set(getApp(p.a).alternatives.map((x) => x.name));
    const inB = new Set(getApp(p.b).alternatives.map((x) => x.name));
    const n = pairNames(p);
    for (const { pick, standsIn } of picks) {
      assert.ok(![n.a, n.b].includes(pick.name) && !pick.name.startsWith(`${n.a} `) && !pick.name.startsWith(`${n.b} `), pick.name);
      assert.ok(standsIn === n.b ? inB.has(pick.name) : inA.has(pick.name), `${pairSlug(p)}: ${pick.name}`);
    }
  }
});

test('page source: no Product, Offer or rating data, and the sitemap lists live pairs only', () => {
  const page = readFileSync('src/pages/compare/[pair].astro', 'utf8');
  const list = readFileSync('src/pages/compare/index.astro', 'utf8');
  for (const s of [page, list]) assert.doesNotMatch(s, /'(?:Product|Offer|AggregateOffer|AggregateRating|Review|SoftwareApplication)'/);
  assert.match(readFileSync('src/pages/sitemap.xml.js', 'utf8'), /livePairs\(\)/);
});
