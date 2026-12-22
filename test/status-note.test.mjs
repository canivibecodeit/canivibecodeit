/* statusNote: one factual line for a product that is alive but changing, and
   the price wording for one that is closed to new customers. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp, isClosedToNew, priceLabel } from '../src/lib/apps.js';
import { altHead } from '../src/lib/alt-page.js';
import { appLastChecked } from '../src/lib/freshness.js';
import { STATUS_NOTE_MAX, validateApp } from '../src/lib/validate-app.js';

const base = getApp('moz-pro');
const note = { text: 'Moz Pro was renamed on June 2, 2026.', date: '2026-12-22', url: 'https://moz.com/blog' };
const problems = (statusNote, extra = {}) => validateApp({ ...base, ...extra, statusNote }).filter((p) => p.includes('statusNote'));

test('optional: absent, null and a complete note pass', () => {
  assert.deepEqual(problems(undefined), []);
  assert.deepEqual(problems(null), []);
  assert.deepEqual(problems(note), []);
});

test('text: one short line that ends with a full stop', () => {
  assert.equal(STATUS_NOTE_MAX, 200);
  assert.deepEqual(problems({ ...note, text: `${'a'.repeat(199)}.` }), []);
  for (const text of ['', undefined, 5, 'No full stop', ' Padded.', 'Two\nlines.', `${'a'.repeat(200)}.`]) {
    assert.equal(problems({ ...note, text }).length, 1, JSON.stringify(text));
  }
  assert.ok(validateApp({ ...base, statusNote: { ...note, text: 'A <b>bold</b> claim.' } }).some((p) => p.includes('"<" or ">"')));
});

test('date: a real day', () => {
  for (const date of ['2026-02-30', '2026-13-01', '22 Dec 2026', '2026-12', null, undefined, 20261222]) {
    assert.equal(problems({ ...note, date }).length, 1, String(date));
  }
});

test('url: https only', () => {
  for (const url of ['http://moz.com', 'moz.com', 'javascript:alert(1)', 'https://', 'https://a b.com', '', null]) {
    assert.equal(problems({ ...note, url }).length, 1, String(url));
  }
});

test('shape: an object with these three keys, never on a discontinued app', () => {
  for (const bad of ['a string', [], 5, true]) assert.equal(problems(bad).length, 1, JSON.stringify(bad));
  assert.match(problems({ ...note, comment: 'x' })[0], /unknown key "comment"/);
  assert.match(problems(note, { discontinued: 'shut down in 2025' })[0], /alive/);
});

test('the day the note was read counts as a check of the app page', () => {
  const app = { pricing: { checkedOn: '2026-08-01' }, alternatives: [], statusNote: note };
  assert.equal(appLastChecked(app, Date.parse('2027-01-01')), '2026-12-22');
});

test('closed to new customers: the price is labelled, never as an open offer', () => {
  const closed = { ...base, salesEndedOn: '2026-05-31' };
  assert.equal(isClosedToNew(closed), true);
  assert.equal(isClosedToNew(base), false);
  assert.equal(isClosedToNew({ ...closed, discontinued: 'shut down in 2025' }), false);
  assert.equal(priceLabel(closed), '$49/mo');
  const head = { name: 'Moz', seoName: 'Moz', free: 4, paid: 2, checked: '2026-08-14' };
  assert.match(altHead(closed, head).description, / Moz itself costs \$49\/mo for existing customers\.$/);
  assert.match(altHead(base, head).description, / Moz itself costs \$49\/mo\.$/);
});

test('both pages print the note with its link; the price answer carries it', () => {
  const page = readFileSync('src/pages/[slug].astro', 'utf8');
  const alt = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(page, /<AppNotice note=\{statusNote\}>\{statusNote\.text\}<\/AppNotice>/);
  assert.match(alt, /<AppNotice note=\{app\.statusNote\}>\{app\.statusNote\.text\}<\/AppNotice>/);
  // Near the top: before the stats line and the intro.
  assert.ok(page.indexOf('<AppNotice note=') < page.indexOf('<div class="stats">'));
  assert.ok(alt.indexOf('<AppNotice note=') < alt.indexOf('<p class="alt-intro">'));
  assert.match(page, /q: `How much does \$\{app\.name\} cost\?`,\s+a: withStatus\(/);
});

test('the check date never runs into the sentence before it', () => {
  // The build drops the line break between the slot and the span.
  assert.match(readFileSync('src/components/AppNotice.astro', 'utf8'), /<slot \/>\s+\{note && ' '\}\s+\{note && \(/);
});

test('the closed line is one string: a component slot drops the space between two expressions', () => {
  const page = readFileSync('src/pages/[slug].astro', 'utf8');
  assert.match(page, /<AppNotice>\{`🪦 \$\{baseName\} \$\{discontinued\}\. /);
});

test('closesOn: a real day with a note', () => {
  const at = (closesOn, extra = {}) => validateApp({ ...base, statusNote: note, closesOn, ...extra }).filter((p) => p.includes('closesOn'));
  assert.deepEqual(at('2027-03-01'), []);
  assert.deepEqual(at(null, { statusNote: null }), []);
  assert.equal(at('2027-02-30').length, 1);
  assert.equal(at('2027-03-01', { statusNote: null }).length, 1);
});

test('retired in one country only: alive, with a note', () => {
  const sage = getApp('sage-accounting');
  assert.equal(sage.discontinued, undefined);
  assert.equal(sage.priceMonthly, null);
  assert.match(sage.statusNote.text, /retired in the US on December 31, 2024.*still sold in the UK, Canada and other countries/);
});

test('real data: every note passes the rules', () => {
  for (const app of allApps().filter((a) => a.statusNote)) assert.deepEqual(validateApp(app), [], app.slug);
});
