/* The /compare/<a>-vs-<b> pages (lib/compare.js, lib/validate-compare.js):
   the data, the gate that decides whether a page exists, and the sentences.
   Run: npm test */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp, runsText } from '../src/lib/apps.js';
import {
  allPairs, answersLastChecked, changedTables, comparisonLinks, conditions, confirmed, differences, findPair, freePicks, freePicksTitle, isAnswer, isLive, livePairs,
  movingLines, oldTableDay, pairHead, pairLabel, pairLastChecked, pairNames, pairPath, pairSlug, pickAnswer, planConditions, planPrice, priceCells, rebuildLinks, seatStepLine, sourceLinks, tablePrint, teamCost, teamLines, wasRemoved,
} from '../src/lib/compare.js';
import { validateApp } from '../src/lib/validate-app.js';
import { checkAgainstTables, pairWarnings, reviewState, validatePair } from '../src/lib/validate-compare.js';

const slugs = new Set(allApps().map((a) => a.slug));
const files = readdirSync('data/compare').filter((f) => f.endsWith('.json'));
const read = (f) => JSON.parse(readFileSync(`data/compare/${f}`, 'utf8'));
const check = (pair, file = `${pair.a}-vs-${pair.b}.json`) => validatePair(pair, { file, slugs });

const ans = (value) => ({ value, url: 'https://example.com/help', checkedOn: '2026-12-20' });
// The plan table `sold` gives an app, and its fingerprint.
const TIERS = [{ name: 'Pro', monthly: 5, per: 'user' }];
const PRINT = tablePrint({ tiers: TIERS });
const make = (over = {}) => ({
  a: 'clickup',
  b: 'jira',
  reviewedOn: '2026-12-22',
  reviewedTables: { a: PRINT, b: PRINT },
  about: 'The one is made for software teams. The other puts tasks and documents in one tool.',
  description: 'The one is for software teams, the other for tasks and documents. Free plans, guests and prices side by side.',
  team: [{ a: 'Pro', b: 'Pro' }],
  rebuild: 'Partly, both. An agent can build tasks and a board in a weekend. Hard to copy: the integrations.',
  questions: Array.from({ length: 7 }, (_, i) => ({ question: `Question ${i + 1}?`, a: ans(`yes ${i}`), b: ans(`no ${i}`) })),
  chooseA: [{ condition: 'you want one', questions: [1] }],
  chooseB: [{ condition: 'you want the other', questions: [2] }],
  limits: { a: [], b: [] },
  moving: { aToB: ans('Import from a CSV file'), bToA: null },
  ...over,
});
const sold = (slug, tiersCheckedOn = '2026-12-10', over = {}) => ({ slug, name: slug, pricing: { tiers: TIERS, tiersCheckedOn }, ...over });

test('every pair file is valid and each pair is there once', () => {
  assert.ok(files.length > 0);
  for (const f of files) assert.deepEqual(check(read(f), f), [], f);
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
    'yes on both sides': { questions: q({ a: ans('Yes'), b: ans('Yes, from Premium') }) },
    'no on both sides': { questions: q({ a: ans('No, it is in Premium'), b: ans('No') }) },
    'same, but one side open': { questions: q({ b: null, difference: false }) },
    'condition on an open answer': { questions: q({ a: null }) },
    'condition on no question': { chooseA: [{ condition: 'you want one', questions: [99] }] },
    'condition as a sentence': { chooseA: [{ condition: 'You want one.', questions: [1] }] },
    'no conditions': { chooseB: [] },
    'empty limit': { limits: { a: [null], b: [] } },
    'review without a day': { reviewedOn: true },
    'review without the tables': { reviewedTables: undefined },
    'tables without a review': { reviewedOn: undefined, chooseA: [], chooseB: [] },
    'a made-up fingerprint': { reviewedTables: { a: PRINT, b: 'x' } },
    'live without a day': { liveSince: true },
    'removed without a day': { removedOn: 'yes' },
    'condition on an answer the vendor does not state': { questions: q({ b: { notStated: true, url: 'https://example.com', checkedOn: '2026-12-20' } }) },
    'condition on equal answers': { questions: q({ difference: false }) },
    'not stated, with a value': { questions: q({ a: { ...ans('x'), notStated: true } }), chooseA: [{ condition: 'you want one', questions: [2] }] },
    'not listed as a no': { questions: q({ a: ans('No free plan is listed') }) },
    'a price outside the table that the answer does not name': { questions: q({ a: { ...ans('x'), outsideTable: ['$5'] } }) },
    'no opening': { about: undefined },
    'no description': { description: undefined },
    'no sentence on rebuilding': { rebuild: undefined },
    'no plans for five people': { team: undefined },
    'three lines for five people': { team: Array(3).fill({ a: 'Pro', b: 'Pro' }) },
    'a line that does not follow "five people"': { team: [{ a: 'Pro', b: 'Pro', use: 'with a timeline' }] },
    'a note with a price of its own': { team: [{ a: 'Pro', b: 'Pro', note: 'It is $4 in January.' }] },
    'an opening that names a winner': { about: `${make().about} The first is better.` },
    'a long dash': { rebuild: 'Partly, both \u2014 an agent can build tasks and a board in a weekend, but not the integrations.' },
    'a description too long for a result': { description: `${make().description} ${make().description}` },
    'an example on no row': { example: { text: 'Six people pay $30.', questions: [99] } },
    'a sum the example does not name': { example: { text: 'Six people pay $30.', questions: [1], sums: [{ text: '$36', side: 'a', plan: 'Pro', people: 6 }] } },
    'a price scope without a source': { priceScope: { value: 'The prices are for Tool Classic.', checkedOn: '2026-12-20' } },
    'a price scope that is no sentence': { priceScope: ans('Tool Classic') },
    'the same page twice': { questions: q({ a: { ...ans('x'), alsoAt: 'https://example.com/help' } }) },
    'the same page twice in a list': { questions: q({ a: { ...ans('x'), alsoAt: ['https://example.com/2', 'https://example.com/2'] } }) },
    'a list of one page': { questions: q({ a: { ...ans('x'), alsoAt: ['https://example.com/2'] } }) },
    'four pages': { questions: q({ a: { ...ans('x'), alsoAt: ['https://example.com/2', 'https://example.com/3', 'https://example.com/4'] } }) },
    'a list with no address in it': { questions: q({ a: { ...ans('x'), alsoAt: ['https://example.com/2', 'help'] } }) },
    'our search in place of an answer': { moving: { aToB: ans('No importer found'), bToA: null } },
  };
  for (const [name, over] of Object.entries(planted)) assert.ok(check(make(over)).length > 0, name);
  assert.ok(check(make(), 'jira-vs-clickup.json').length > 0);
  // Read, but the vendor does not state it: fine where no condition rests on it.
  const silent = { notStated: true, url: 'https://example.com', checkedOn: '2026-12-20' };
  assert.deepEqual(check(make({ questions: q({ a: silent }), chooseA: [{ condition: 'you want one', questions: [2] }] })), []);
  // Only a pair that was not reviewed may lack conditions.
  assert.deepEqual(check(make({ reviewedOn: undefined, reviewedTables: undefined, chooseA: [] })), []);
  // "your data" is about the product, "our data" is about us.
  assert.deepEqual(check(make({ questions: q({ question: 'Can you export your data?' }) })), []);
  assert.ok(check(make({ questions: q({ a: ans('Not in our data') }) })).length > 0);
});

test('gate: reviewed, six differences, both plan tables recent, both apps sold', () => {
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
  // No page switches itself on: without the review day a pair stays off,
  // however recent its plan tables are.
  assert.equal(isLive(make({ reviewedOn: undefined }), { app: apps() }), false);
  assert.equal(isLive(make({ removedOn: '2027-02-01' }), { app: apps() }), false);
  assert.equal(isLive(make({ chooseB: [] }), { app: apps() }), false);
  const fresh = (s) => ({ ...getApp(s), pricing: { ...getApp(s).pricing, tiersCheckedOn: '2027-01-01' } });
  for (const p of allPairs()) {
    assert.equal(isLive({ ...p, reviewedOn: undefined }, { app: fresh }), false, pairSlug(p));
    // The day is set only on a pair that passes everything else.
    if (p.reviewedOn && !p.removedOn) assert.equal(isLive({ ...p, liveSince: '2026-12-22' }, { app: fresh }), true, pairSlug(p));
  }
  const tiers = TIERS;
  assert.equal(isLive(pair, { app: apps({}, { pricing: { tiers, tiersCheckedOn: '2026-11-30' } }) }), false);
  assert.equal(isLive(pair, { app: apps({}, { pricing: { tiers } }) }), false);
  assert.equal(isLive(pair, { app: apps({}, { pricing: { tiers: [], tiersCheckedOn: '2026-12-10' } }) }), false);
  assert.equal(isLive(pair, { app: () => undefined }), false);
  const closed = allApps().find((a) => a.discontinued);
  assert.equal(isLive(pair, { app: apps({ discontinued: closed.discontinued }) }), false);
});

test('fingerprint of a plan table: names, prices and units, in any order', () => {
  const rows = [{ name: 'Core', monthly: 12, annualPerMonth: 9, per: 'user', limits: 'x', notes: null }, { name: 'Max', monthly: 120, annualPerMonth: 100, per: 'user' }];
  const print = (tiers, over = {}) => tablePrint({ tiers, ...over });
  const base = print(rows);
  assert.match(base, /^[0-9a-f]{12}$/);
  assert.equal(print([rows[1], { ...rows[0], limits: 'y', notes: 'z' }], { tiersCheckedOn: '2027-01-01' }), base);
  for (const [name, tiers, over] of [
    ['a new plan', [...rows, { name: 'Lite', monthly: 5 }]],
    ['a plan less', [rows[0]]],
    ['a new name', [{ ...rows[0], name: 'Unlimited' }, rows[1]]],
    ['a new price', [{ ...rows[0], monthly: 13 }, rows[1]]],
    ['a new yearly price', [{ ...rows[0], annualPerMonth: null }, rows[1]]],
    ['a price paid once', [{ ...rows[0], once: 99 }, rows[1]]],
    ['another unit', [{ ...rows[0], per: 'workspace' }, rows[1]]],
    ['its own unit', [{ ...rows[0], unit: 'builder' }, rows[1]]],
    ['the vendor\'s own price', [{ ...rows[0], vendorPrice: { monthly: 11 } }, rows[1]]],
    ['another currency', rows, { convertedFrom: 'EUR' }],
    ['a minimum of seats', [{ ...rows[0], minSeats: 3 }, rows[1]]],
    ['an offer', [{ ...rows[0], promo: 'first-year price' }, rows[1]]],
    ['a yearly plan in steps', [{ ...rows[0], yearlyTotal: { price: 950, upTo: 10 } }, rows[1]]],
    ['seats in steps', [{ ...rows[0], seatSteps: [1, 5] }, rows[1]]],
    ['the people it covers', [{ ...rows[0], seats: { included: 5 } }, rows[1]]],
  ]) assert.notEqual(print(tiers, over), base, name);
});

test('a plan table that changed: a new page stays off, a live one stays up, and both ask for a new look', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const apps = (b) => (s) => (s === 'clickup' ? sold(s) : sold(s, '2026-12-20', b ? { pricing: { tiers: b, tiersCheckedOn: '2026-12-20' } } : {}));
  const newPrice = apps([{ name: 'Pro', monthly: 6, per: 'user' }]);
  const online = make({ liveSince: '2026-12-22' });
  assert.deepEqual(changedTables(make(), apps()), []);
  assert.deepEqual(changedTables(make(), newPrice), ['jira']);
  assert.equal(isLive(make(), { app: newPrice }), false);
  assert.equal(isLive(online, { app: newPrice }), true);
  assert.equal(isLive({ ...online, removedOn: '2026-12-23' }, { app: newPrice }), false);
  assert.deepEqual(reviewState(online, apps(), now).warnings, []);
  assert.match(reviewState(make(), apps(), now).warnings.join(), /has no liveSince/);
  assert.match(reviewState(make(), newPrice, now).warnings[0], /plan table of jira is not the one reviewed on 2026-12-22 \(the page is off\)/);
  assert.match(reviewState(online, newPrice, now).warnings[0], /the page stays up/);
  // The text names a price: wrong at the review it fails, after a change it only warns.
  const priced = { ...online, questions: [{ ...online.questions[0], b: ans('Pro, $5 a month') }, ...online.questions.slice(1)] };
  assert.deepEqual(reviewState(priced, apps(), now).problems, []);
  const later = reviewState(priced, newPrice, now);
  assert.deepEqual(later.problems, []);
  assert.match(later.warnings[1], /names \$5/);
  const wrong = { ...online, questions: [{ ...online.questions[0], b: ans('Pro, $7 a month') }, ...online.questions.slice(1)] };
  assert.equal(reviewState(wrong, apps(), now).problems.length, 1);
  // The page says when it was compared and whose plans changed.
  assert.match(readFileSync('src/pages/compare/[pair].astro', 'utf8'), /Compared on \{pair\.reviewedOn\}\. The plans of \{changed/);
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

test('titles: the two names, the number of differences, 70 characters at most; a description per pair', () => {
  const written = allPairs().map((p) => p.description).filter(Boolean);
  assert.equal(new Set(written).size, written.length);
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
  // Nor one the vendor's page does not state.
  pair.questions[2].a = { notStated: true, url: 'https://example.com', checkedOn: '2026-12-20' };
  assert.equal(differences(pair).length, 4);
  for (const p of allPairs()) assert.ok(differences(p).every((q) => isAnswer(q.a) && isAnswer(q.b)));
});

test('conditions: confirmed for both apps, printed without a remark', () => {
  assert.deepEqual(conditions(make(), 'a'), ['you want one']);
  const said = pickAnswer(make());
  assert.ok(said.startsWith(make().about) && said.endsWith('Pick ClickUp if: you want one. Pick Jira if: you want the other.'), said);
  for (const p of allPairs()) {
    for (const c of [...p.chooseA, ...p.chooseB]) {
      for (const n of c.questions) assert.ok(differences(p).includes(p.questions[n - 1]), `${pairSlug(p)}: ${c.condition}`);
      assert.doesNotMatch(c.condition, /not confirmed/);
    }
  }
});

test('plan table: words a visitor understands, and the vendor\'s own currency', () => {
  const app = { pricing: {} };
  const row = (over) => ({ name: 'Pro', monthly: null, annualPerMonth: null, per: 'user', ...over });
  const both = (t, a = app) => [planPrice(a, t, 'monthly'), planPrice(a, t, 'annualPerMonth')];
  assert.deepEqual(both(row({ monthly: 12, annualPerMonth: 9.5 })), ['$12 per user', '$9.50 per user']);
  assert.deepEqual(both(row({ monthly: 20, per: 'workspace' })), ['$20', 'no yearly price']);
  assert.deepEqual(both(row({ annualPerMonth: 4 })), ['yearly only', '$4 per user']);
  // No price in either column: the same words as in the app page's plan table.
  assert.deepEqual(both(row({})), ['not confirmed', 'not confirmed']);
  assert.deepEqual(both(row({ name: 'Enterprise' })), ['custom', 'custom']);
  assert.deepEqual(both(row({ monthly: 0 })), ['free', 'free']);
  assert.deepEqual(both(row({ monthly: 0, kind: 'usage' })), ['billed by use', 'billed by use']);
  assert.deepEqual(both(row({ once: 249.99 })), ['$249.99 once', 'one payment']);
  const euro = { pricing: { convertedFrom: 'EUR' } };
  assert.deepEqual(both(row({ monthly: 27.73, annualPerMonth: 23.11, per: 'workspace', vendorPrice: { monthly: 24, annualPerMonth: 20 } }), euro), ['€24', '€20']);
  // The rows these words exist for.
  const tier = (slug, name) => [getApp(slug), getApp(slug).pricing.tiers.find((t) => t.name === name)];
  assert.equal(planPrice(...tier('firebase-blaze', 'Blaze'), 'monthly'), 'billed by use');
  assert.equal(planPrice(...tier('superwhisper', 'Pro Lifetime'), 'monthly'), '$249.99 once');
  assert.equal(planPrice(...tier('n8n-cloud', 'Starter (Cloud)'), 'monthly'), '€24');
  assert.equal(planPrice(...tier('waalaxy', 'Pro'), 'annualPerMonth'), '€19 per user');
});

test('plan table: a price that fits neither column stands in one wide cell, a condition next to the plan', () => {
  const app = { pricing: {}, category: 'pm' };
  const row = (over) => ({ name: 'Pro', monthly: null, annualPerMonth: null, per: 'user', ...over });
  assert.deepEqual(priceCells(app, row({ name: 'Enterprise', limits: '$179,000 a year for 801 to 1,000 users; yearly billing only.' })), ['$179,000 a year for 801 to 1,000 users']);
  assert.deepEqual(priceCells(app, row({ limits: 'From $7 a month, you choose the price.' })), ['From $7 a month, you choose the price']);
  assert.deepEqual(priceCells(app, row({ name: 'Enterprise', limits: 'Unlimited users.' })), ['custom', 'custom']);
  assert.deepEqual(priceCells(app, row({ monthly: 5, annualPerMonth: 4, limits: '$5 a month.' })), ['$5 per user', '$4 per user']);
  assert.equal(planConditions(app, row({ monthly: 5, minSeats: 3 })), 'at least 3 seats');
  assert.equal(planConditions(app, row({ monthly: 5, promo: 'first-year price' })), 'first-year price');
  assert.equal(planConditions(app, row({ monthly: 5 })), '');
  // Asana sells no single seat; Jira sells Enterprise by the year.
  const tier = (slug, name) => [getApp(slug), getApp(slug).pricing.tiers.find((t) => t.name === name)];
  assert.equal(planConditions(...tier('asana', 'Starter')), 'at least 2 seats');
  assert.equal(priceCells(...tier('jira', 'Enterprise')).length, 1);
  const page = readFileSync('src/pages/compare/[pair].astro', 'utf8');
  assert.match(page, /planConditions\(s\.app, t\)/);
  assert.match(page, /priceCells\(s\.app, t\)/);
});

test('vendorPrice needs the currency it is in', () => {
  const app = structuredClone(getApp('waalaxy'));
  const problems = () => validateApp(app).filter((p) => p.includes('vendorPrice'));
  assert.deepEqual(problems(), []);
  delete app.pricing.convertedFrom;
  assert.equal(problems().length, 3);
  app.pricing.convertedFrom = 'EUR';
  app.pricing.tiers[0].vendorPrice = { monthly: '39' };
  assert.equal(problems().length, 1);
});

test('text against the plan tables: a price or plan that is not there is refused', () => {
  const pricing = (over = {}) => ({
    a: { tiers: [{ name: 'Free', monthly: 0 }, { name: 'Core', monthly: 12, annualPerMonth: 9, per: 'user' }, { name: 'Enterprise', monthly: null, annualPerMonth: null }] },
    b: { tiers: [{ name: 'Standard', monthly: 9.7, annualPerMonth: 7.92, per: 'user' }, { name: 'Premium', monthly: 19.6, annualPerMonth: 16.25 }], ...over },
  });
  const found = (over, p) => checkAgainstTables(make({ team: [{ a: 'Core', b: 'Standard' }], ...over }), pricing(p)).length;
  const say = (a, b = 'x') => ({ questions: [{ question: 'Question 1?', a: typeof a === 'string' ? ans(a) : a, b: ans(b) }, ...make().questions.slice(1)] });
  assert.equal(found(), 0);
  assert.equal(found(say('From Core, $12 a month or $108 a year', 'Standard ($9.70 a month)')), 0);
  assert.equal(found(say('From Core, $13 a month')), 1);
  assert.equal(found(say('From Business')), 1);
  assert.equal(found(say('x', 'From Core')), 1);
  // A fee is declared; the start of a sentence is no plan name.
  assert.equal(found(say({ ...ans('Core, then $0.50 each'), outsideTable: ['$0.50'] })), 0);
  assert.equal(found(say('Standard export is on every plan')), 0);
  // A condition may name either app's plans.
  assert.equal(found({ chooseB: [{ condition: 'you do not want to pay for Core', questions: [2] }] }), 0);
  assert.equal(found({ chooseB: [{ condition: 'you want it under $30', questions: [2] }] }), 1);
  // Euros: the vendor's own price on each priced row, and no price in a condition.
  const euro = { convertedFrom: 'EUR', tiers: [{ name: 'Standard', monthly: 11, annualPerMonth: 9, per: 'user', vendorPrice: { monthly: 10, annualPerMonth: 8 } }] };
  assert.equal(found(say('x', 'Standard, €10 a month or €96 a year'), euro), 0);
  assert.equal(found(say('x', 'Standard, $10 a month'), euro), 1);
  // Without the vendor's own price, neither the table nor the line for five people can be printed.
  assert.equal(found({}, { ...euro, tiers: [{ name: 'Standard', monthly: 11, per: 'user' }] }), 2);
  assert.equal(found({ chooseA: [{ condition: 'you want it under $12', questions: [1] }] }, euro), 1);
});

test('what five people pay: worked out from the plan tables', () => {
  const app = (t, over = {}) => ({ pricing: { tiers: [{ name: 'Pro', monthly: 10, annualPerMonth: 8, per: 'user', ...t }], ...over } });
  const cost = (t, people, over) => {
    const c = teamCost(app(t, over), 'Pro', people);
    return c && [c.monthly, c.yearly, c.year];
  };
  assert.deepEqual(cost({}), [50, 40, null]);
  assert.deepEqual(cost({ minSeats: 10 }), [100, 80, null]);
  assert.deepEqual(cost({ annualPerMonth: null }), [50, null, null]);
  // $49.99 a year is $4.17 a month: five people pay five times the year.
  assert.deepEqual(cost({ monthly: 4.99, annualPerMonth: 4.17, limits: '$49.99 a year.' }), [24.95, 20.83, null]);
  // A yearly plan sold in steps has the price of the step, and none above it.
  const steps = { annualPerMonth: null, yearlyTotal: { price: 950, upTo: 10 } };
  assert.deepEqual(cost(steps), [50, null, 950]);
  assert.deepEqual(cost(steps, 11), [110, null, null]);
  // Seats sold in steps: six people pay for ten; above the last step nothing is known.
  const inSteps = { minSeats: 2, seatSteps: [2, 3, 4, 5, 10] };
  assert.deepEqual(cost(inSteps), [50, 40, null]);
  assert.deepEqual(cost(inSteps, 6), [100, 80, null]);
  assert.equal(cost(inSteps, 11), null);
  // One price for the account: only where the row says how many it covers.
  const flat = { per: 'workspace' };
  assert.equal(cost(flat), null);
  assert.deepEqual(cost({ ...flat, seats: { included: 'unlimited' } }), [10, 8, null]);
  assert.deepEqual(cost({ ...flat, seats: { included: 5, max: 5 } }), [10, 8, null]);
  assert.equal(cost({ ...flat, seats: { included: 3 } }), null);
  assert.deepEqual(cost({ ...flat, seats: { included: 1, extra: 20, max: 5 } }), [90, 88, null]);
  assert.equal(cost({ ...flat, seats: { included: 1, extra: 20, max: 5 } }, 6), null);
  assert.deepEqual(cost({ vendorPrice: { monthly: 9, annualPerMonth: 7 } }, 5, { convertedFrom: 'EUR' }), [45, 35, null]);
  assert.equal(teamCost(app({ kind: 'usage' }), 'Pro').byUse, true);
  assert.equal(teamCost(app({}), 'Team'), null);
  // The sentences, from the real tables.
  const line = (a, b, plans, names) => teamLines(make({ a, b, team: [plans], names }))[0];
  assert.equal(line('asana', 'jira', { a: 'Starter', b: 'Standard' }), 'For five people, Asana Starter costs $67.45 a month, or $54.95 a month billed yearly. Jira Standard costs $48.50 a month. Its yearly price is $950 for 1 to 10 users, so five people pay less by the month.');
  assert.equal(line('quickbooks-online', 'xero', { a: 'Plus', b: 'Established', use: 'who track projects' }, { a: 'QuickBooks' }), 'For five people who track projects, QuickBooks Plus costs $140 a month. Xero Established costs $97. Both bill monthly only.');
  assert.match(line('n8n-cloud', 'zapier', { a: 'Starter (Cloud)', b: 'Team' }), /n8n\w* Starter costs \u20ac24 a month, or \u20ac20 a month billed yearly\. Zapier Team costs \$103\.50/);
  assert.match(line('firebase-blaze', 'supabase-pro', { a: 'Blaze', b: 'Pro' }, { a: 'Firebase', b: 'Supabase' }), /^Firebase Blaze has no monthly fee; you pay for use\. Supabase Pro costs \$25 a month, billed monthly only\.$/);
  assert.equal(
    seatStepLine(make({ a: 'asana', b: 'clickup', team: [{ a: 'Starter', b: 'Core' }] })),
    'Asana sells seats in steps, so a team of six pays for 10: $134.90 a month on Starter, or $109.90 billed yearly. For six, ClickUp Core costs $72, or $54 billed yearly.',
  );
  assert.match(seatStepLine(make({ a: 'asana', b: 'jira', team: [{ a: 'Starter', b: 'Standard' }] })), / For six, Jira Standard costs \$58\.20 a month\.$/);
  assert.match(line('firebase-blaze', 'supabase-pro', { a: 'Blaze', b: 'Pro', plus: { b: 'use above its limits' } }, { a: 'Firebase', b: 'Supabase' }), /costs \$25 a month, plus use above its limits\.$/);
  assert.match(line('lemlist', 'waalaxy', { a: 'Email', b: 'Business', use: 'who only send email', aside: { b: 'which includes LinkedIn' } }), /Waalaxy Business, which includes LinkedIn, costs \u20ac695/);
  assert.match(line('n8n-cloud', 'zapier', { a: 'Starter (Cloud)', b: 'Team', dollars: true }), /costs \u20ac24 \(about \$26\) a month, or \u20ac20 \(about \$21\) a month billed yearly\. Zapier Team costs \$103\.50/);
  // Two entries that differ in one plan are one line.
  assert.deepEqual(teamLines(make({ a: 'asana', b: 'trello', team: [{ a: 'Starter', b: 'Standard' }, { a: 'Starter', b: 'Premium', use: 'who need a timeline' }] })), [
    'For five people, Trello Standard costs $30 a month, or $25 a month billed yearly. Asana Starter costs $67.45, or $54.95. If they need a timeline, Asana Starter has it; Trello needs Premium, at $62.50, or $50 billed yearly.',
  ]);
  assert.equal(seatStepLine(make({ a: 'clickup', b: 'notion', team: [{ a: 'Core', b: 'Plus' }] })), null);
  // Every pair with an opening gets its line.
  for (const p of allPairs().filter((x) => x.about)) assert.ok(teamLines(p).length && teamLines(p).every(Boolean), pairSlug(p));
});

test('a conversion has to be the one of the plan table', () => {
  const euro = { convertedFrom: 'EUR', tiers: [{ name: 'Pro', monthly: 148.59, annualPerMonth: 73.76, per: 'user', vendorPrice: { monthly: 139, annualPerMonth: 69 } }] };
  const dollar = { tiers: TIERS };
  const found = (text) => checkAgainstTables(make({ example: { text, questions: [1] } }), { a: dollar, b: euro });
  assert.deepEqual(found('It costs \u20ac139 (about $149) a month.'), []);
  assert.match(found('It costs \u20ac139 (about $139) a month.').join(), /not the rate of the plan table/);
  const picked = (condition) => checkAgainstTables(make({ chooseB: [{ condition, questions: [1] }] }), { a: dollar, b: euro });
  assert.deepEqual(picked('one person pays yearly: \u20ac69 (about $74) a month'), []);
  assert.match(picked('one person pays yearly: \u20ac69 a month').join(), /different currencies/);
  assert.match(picked('one person pays $5 a month').join(), /different currencies/);
});

test('the opening says which product the prices are for', () => {
  const pricing = { tiers: TIERS };
  const scope = { ...ans('The prices are for Tool Classic. Tool AI costs $100 a month.'), checkedOn: '2026-12-22' };
  const pair = make({ priceScope: { ...scope, outsideTable: ['$100'] } });
  assert.deepEqual(check(pair), []);
  assert.deepEqual(checkAgainstTables(pair, { a: pricing, b: pricing }), []);
  assert.match(checkAgainstTables(make({ priceScope: scope }), { a: pricing, b: pricing }).join(), /priceScope names \$100/);
  assert.match(pickAnswer(pair), /The prices are for Tool Classic\. Tool AI costs \$100 a month\. Pick /);
  assert.equal(answersLastChecked(pair, new Date('2026-12-31')), '2026-12-22');
});

test('a sum in the example has to come out of the plan table', () => {
  const pricing = { tiers: TIERS };
  const found = (text, sum) => checkAgainstTables(make({ example: { text: `Six people pay ${text} a month.`, questions: [1], sums: [{ text: sum, side: 'a', plan: 'Pro', people: 6 }] } }), { a: pricing, b: pricing });
  assert.deepEqual(found('$30', '$30'), []);
  assert.match(found('$36', '$36').join(), /pay \$30 a month, not \$36/);
  assert.equal(checkAgainstTables(make({ team: [{ a: 'Pro', b: 'Team' }] }), { a: pricing, b: pricing }).length, 1);
});

test('an answer read on two or three pages links to all of them', () => {
  assert.deepEqual(sourceLinks({ ...ans('x'), alsoAt: 'https://example.com/more' }), ['https://example.com/help', 'https://example.com/more']);
  assert.deepEqual(sourceLinks({ ...ans('x'), alsoAt: ['https://example.com/2', 'https://example.com/3'] }), ['https://example.com/help', 'https://example.com/2', 'https://example.com/3']);
  assert.deepEqual(sourceLinks(ans('x')), ['https://example.com/help']);
  assert.deepEqual(sourceLinks(null), []);
  assert.deepEqual(check(make({ limits: { a: [{ ...ans('x'), alsoAt: 'https://example.com/more' }], b: [] } })), []);
  assert.deepEqual(check(make({ limits: { a: [{ ...ans('x'), alsoAt: ['https://example.com/2', 'https://example.com/3'] }], b: [] } })), []);
});

test('plan tables that age: a warning after 90 days, a note on the page from 120', () => {
  const now = new Date('2027-04-21T12:00:00Z');
  assert.deepEqual(pairWarnings(make(), '2027-01-21', now), []);
  assert.equal(pairWarnings(make(), '2027-01-20', now).length, 1);
  assert.deepEqual(reviewState(make({ reviewedOn: undefined }), getApp, now), { problems: [], warnings: [] });
  const pair = make();
  const day = [pair.a, pair.b].map((s) => getApp(s).pricing.tiersCheckedOn).sort()[0];
  const later = (n) => new Date(Date.parse(`${day}T06:00:00Z`) + n * 86400000);
  assert.equal(oldTableDay(pair, later(119)), null);
  assert.equal(oldTableDay(pair, later(120)), day);
});

test('a removed pair leads to the list, in either order; one that was never live does not', () => {
  const pairs = [make({ removedOn: '2027-02-01' }), make({ b: 'linear', reviewedOn: undefined })];
  assert.equal(wasRemoved('clickup-vs-jira', pairs), true);
  assert.equal(wasRemoved('jira-vs-clickup', pairs), true);
  assert.equal(wasRemoved('clickup-vs-linear', pairs), false);
});

test('moving and rebuilding: both directions, the verdict points to the app page', () => {
  const m = movingLines(make());
  assert.deepEqual(m.lines.map((l) => l.text), ['Import from a CSV file.', 'We could not confirm this.']);
  assert.equal(m.known, true);
  assert.equal(movingLines(make({ moving: { aToB: null, bToA: null } })).known, false);
  // A "no" has no prompt to offer.
  assert.deepEqual(rebuildLinks(make({ a: 'firebase-blaze', b: 'supabase-pro', names: { a: 'Firebase', b: 'Supabase' } })), [
    { href: '/firebase-blaze', text: 'Why Firebase is hard to replace' },
    { href: '/supabase-pro', text: 'Supabase: the prompt, and what you lose' },
  ]);
  // The sentence says the same as the verdict on each app's page.
  const word = { yes: /\byes\b/i, kinda: /\bpartly\b/i, no: /\bno\b/i };
  for (const p of allPairs().filter((x) => x.rebuild)) for (const s of [p.a, p.b]) assert.match(p.rebuild, word[getApp(s).verdict], `${pairSlug(p)}: ${s}`);
  // The section stays out when both ways are open.
  const page = readFileSync('src/pages/compare/[pair].astro', 'utf8');
  assert.match(page, /\{moving\.known && \(/);
});

test('free picks: a side whose list does not fit the page stays out', () => {
  // The CRMs on Waalaxy's list do not automate LinkedIn.
  const pair = make({ a: 'lemlist', b: 'waalaxy' });
  assert.ok(freePicks(pair).some((x) => x.standsIn === 'Waalaxy'));
  assert.ok(freePicks({ ...pair, picksFrom: ['a'] }).every((x) => x.standsIn === 'Lemlist'));
  assert.deepEqual(freePicks({ ...pair, picksFrom: [] }), []);
  assert.ok(check(make({ picksFrom: ['jira'] })).length > 0);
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
    // The heading says what the list holds.
    const kinds = new Set(picks.map((x) => x.standsIn));
    const title = freePicksTitle(p, picks);
    if (kinds.size === 1) assert.equal(title, kinds.has('both') ? `Free picks that can replace ${n.a} and ${n.b}` : `Free picks for ${[...kinds][0]}`);
    else assert.equal(title, `Free picks for ${n.a} or ${n.b}`);
  }
});

test('free picks: "runs" says what the vendor\'s hosting costs, as the alternatives page does', () => {
  const cell = /<td>\{runsText\(p\.facts \?\? \{\}\) \?\? 'not checked'\}<\/td>/;
  assert.match(readFileSync('src/pages/compare/[pair].astro', 'utf8'), cell);
  assert.match(readFileSync('src/components/AltCard.astro', 'utf8'), /\['runs', runsText\(f\)\]/);
  assert.equal(runsText({}), null);
  const paid = allPairs().flatMap((p) => freePicks(p)).filter((x) => x.pick.facts?.hosted === 'paid');
  assert.ok(paid.length > 0);
  for (const { pick } of paid) assert.match(runsText(pick.facts), / \(paid\)$/, pick.name);
});

test('page source: no Product, Offer or rating data, and the sitemap lists live pairs only', () => {
  const page = readFileSync('src/pages/compare/[pair].astro', 'utf8');
  const list = readFileSync('src/pages/compare/index.astro', 'utf8');
  for (const s of [page, list]) assert.doesNotMatch(s, /'(?:Product|Offer|AggregateOffer|AggregateRating|Review|SoftwareApplication)'/);
  assert.match(readFileSync('src/pages/sitemap.xml.js', 'utf8'), /livePairs\(\)/);
});
