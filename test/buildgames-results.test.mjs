/* The Build Games results: the published results resolve against the real
   shortlist file, one prize per builder, the categories are the game's
   three in the game's order, and the honourable mentions never include the
   winner of their own category. No database is touched. Run: npm test */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { CATEGORIES } from '../src/lib/buildgames.js';
import { FUND_NOTE, RESULTS, resultsView, usd, winnersAnnounced } from '../src/lib/buildgames-results.js';
import { entryKey, normaliseShortlist, shortlist as finalists } from '../src/lib/buildgames-shortlist.js';

const shortlist = finalists();

test('the results are announced and resolve against the shortlist file', () => {
  assert.equal(winnersAnnounced(), true);
  const view = resultsView(shortlist);
  assert.equal(view.winners.length, 3);
  assert.equal(view.finalists.length, shortlist.length);
  for (const w of view.winners) {
    assert.equal(w.entry.product, w.product, `${w.category}: the product name matches the entry`);
    assert.ok(w.entry.demoUrl.startsWith('https://'), `${w.category}: a demo link`);
    assert.equal(w.mentions.length, 3, `${w.category}: three honourable mentions`);
  }
});

test('the categories are the game page’s three, in its order, under their fixed keys', () => {
  assert.deepEqual(
    RESULTS.winners.map((w) => w.category),
    CATEGORIES.map((c) => c.name)
  );
  assert.deepEqual(
    RESULTS.winners.map((w) => w.key),
    ['replacement', 'creative', 'polished']
  );
});

test('one prize per builder: three different entries win, nothing wins twice', () => {
  const entries = RESULTS.winners.map((w) => w.entry);
  assert.equal(new Set(entries).size, 3);
  const view = resultsView(shortlist);
  const handles = view.winners.map((w) => w.entry.handle.toLowerCase());
  assert.equal(new Set(handles).size, 3, 'three different builders');
});

test('honourable mentions never include the category’s own winner, and never repeat', () => {
  for (const w of RESULTS.winners) {
    assert.ok(!w.mentions.includes(w.entry), `${w.category}: the winner is not also a mention`);
    assert.equal(new Set(w.mentions).size, w.mentions.length, `${w.category}: no repeated mention`);
  }
});

test('the fund note names the pool, the fund and the prize, in house style', () => {
  assert.match(FUND_NOTE, /\$2,750/);
  assert.match(FUND_NOTE, /\$800/);
  assert.ok(!/[\u2014\u2013]/.test(FUND_NOTE), 'no dashes');
  assert.ok(!/admin fee/i.test(FUND_NOTE));
});

test('the fund is three prizes', () => {
  assert.equal(RESULTS.fundCents, RESULTS.prizeCents * RESULTS.winners.length);
  assert.equal(usd(RESULTS.prizeCents), '$800');
  assert.equal(usd(RESULTS.fundCents), '$2,400');
});

test('every finalist has a whole-number total out of 90, listed highest first, and the winners are flagged', () => {
  const view = resultsView(shortlist);
  assert.equal(RESULTS.totals.length, shortlist.length, 'one total per finalist');
  assert.equal(new Set(RESULTS.totals.map(([k]) => k)).size, shortlist.length, 'no key twice');
  for (const f of view.finalists) {
    assert.ok(Number.isInteger(f.total) && f.total >= 0 && f.total <= RESULTS.totalMax, `${f.product}: ${f.total}`);
  }
  const totals = view.finalists.map((f) => f.total);
  assert.deepEqual(totals, [...totals].sort((a, b) => b - a), 'highest first');
  assert.deepEqual(view.finalists.slice(0, 3).map((f) => f.product), ['InMotion', 'openheard', 'Excerpt'], 'ties keep the published order');
  const flagged = view.finalists.filter((f) => f.won).map((f) => f.won.category).sort();
  assert.deepEqual(flagged, [...CATEGORIES.map((c) => c.name)].sort());
});

test('display-name overrides apply to the winners and nowhere else', () => {
  const view = resultsView(shortlist);
  for (const [key, name] of Object.entries(RESULTS.names)) {
    const f = view.finalists.find((x) => x.key === key);
    assert.equal(f.name, name);
  }
  assert.equal(view.finalists.find((f) => f.key === 'bge_b9ysh6kzac').name, 'ibo');
});

test('handle overrides: openheard prints @ibothinks, InMotion prints @Nours_design, others as entered', () => {
  const view = resultsView(shortlist);
  const by = (k) => view.finalists.find((f) => f.key === k);
  assert.equal(by('bge_b9ysh6kzac').handle, 'ibothinks');
  assert.equal(by('bge_4jef5232vz').handle, 'Nours_design');
  assert.equal(by('bge_969k3fecfz').handle, 'cdtreys');
  assert.equal(view.winners.find((w) => w.key === 'creative').entry.handle, 'Nours_design');
});

test('an unknown entry key fails loudly', () => {
  assert.throws(() => resultsView(shortlist.filter((e) => e.key !== RESULTS.winners[0].entry)), /unknown entry/);
  assert.throws(() => resultsView([]), /no shortlist/);
});

test('every finalist has its screenshot set (1440, 1080 and 720 WebP, 720 JPEG fallback)', () => {
  const dir = new URL('../public/thebuildgames/results/', import.meta.url);
  for (const e of shortlist) {
    for (const f of [`${e.key}.webp`, `${e.key}-md.webp`, `${e.key}-sm.webp`, `${e.key}-xs.webp`, `${e.key}-sm.jpg`]) {
      assert.ok(existsSync(new URL(f, dir)), `${e.product}: ${f}`);
    }
  }
});

const RAW = [
  { rank: 2, name: 'Inkwell', handle: '@mira', demoUrl: 'https://inkwell.example/', oneLine: 'notes' },
  { rank: 1, entryId: 'E-01', product: ' Penny <b>Wise</b> ', name: 'Pennywise', handle: 'alex', demoUrl: 'https://penny.example/', oneLine: 'money <b>x</b>' },
  { name: 'Shot list', demoUrl: 'https://shot.example/', oneLine: 'a\u0000b​c' },
];

test('shortlist: keys are stable, order by rank, urls checked, control characters dropped', () => {
  const list = normaliseShortlist(RAW);
  assert.deepEqual(
    list.map((e) => [e.rank, e.key, e.name]),
    [
      [1, 'e-01', 'Pennywise'],
      [2, 'inkwell', 'Inkwell'],
      [3, 'shot-list', 'Shot list'],
    ]
  );
  assert.equal(list[1].handle, 'mira');
  assert.equal(list[0].product, 'Penny <b>Wise</b>', 'product as text; the page escapes it');
  assert.equal(list[1].product, 'Inkwell', 'no product: the entrant name stands in');
  assert.equal(list[0].oneLine, 'money <b>x</b>', 'text is kept as text; the page escapes it');
  assert.equal(list[2].oneLine, 'abc');
  assert.equal(entryKey({ entryId: ' E 01 ' }), 'e-01');
  assert.equal(entryKey({ entryId: 'bge_b9ysh6kzac' }), 'bge_b9ysh6kzac', 'production entry ids keep their underscore');
  assert.equal(entryKey({ name: 'Café Noir!' }), 'cafe-noir');
  assert.throws(() => normaliseShortlist({}), /array/);
  assert.throws(() => normaliseShortlist([{ name: 'x' }]), /demo url/);
  assert.throws(() => normaliseShortlist([{ name: 'x', demoUrl: 'javascript:alert(1)' }]), /demo url/);
  assert.throws(() => normaliseShortlist([{ demoUrl: 'https://a.example/' }]), /name/);
  assert.throws(() => normaliseShortlist([RAW[0], { ...RAW[0], rank: 9 }]), /duplicate/);
});
