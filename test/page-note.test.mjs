/* pageNote: what a reader has to know before using any of an app's free picks,
   and picksInOrder: the picks as listed instead of by stars. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp, isOpenSource, productsWithPage, sortedAlternatives } from '../src/lib/apps.js';
import { alternativesLastChecked } from '../src/lib/freshness.js';
import { PAGE_NOTE_MAX, validateApp } from '../src/lib/validate-app.js';

const base = getApp('waalaxy');
const note = { text: 'A platform forbids this.', date: '2026-12-22', url: 'https://example.com/rules' };
const problems = (pageNote, extra = {}) => validateApp({ ...base, ...extra, pageNote }).filter((p) => p.includes('pageNote'));

test('the note: one line with a day and an https source, only where there are picks', () => {
  for (const ok of [undefined, null, note, { ...note, text: `${'a'.repeat(PAGE_NOTE_MAX - 1)}.` }]) assert.deepEqual(problems(ok), []);
  for (const bad of ['text', [], { ...note, text: 'No full stop' }, { ...note, text: `${'a'.repeat(PAGE_NOTE_MAX)}.` }, { ...note, date: '2026-02-30' }, { ...note, url: 'http://example.com' }, { ...note, more: 1 }]) {
    assert.equal(problems(bad).length, 1, JSON.stringify(bad).slice(0, 80));
  }
  assert.equal(problems(note, { alternatives: [] }).length, 1);
});

test('both pages print the note next to the picks, with its source', () => {
  for (const page of ['src/pages/[slug].astro', 'src/pages/[slug]/alternatives.astro']) {
    assert.match(readFileSync(page, 'utf8'), /<AppNotice note=\{app\.pageNote\}>\{app\.pageNote\.text\}<\/AppNotice>/);
  }
  assert.equal(alternativesLastChecked({ alternatives: [], pageNote: note }, Date.parse('2027-01-01')), '2026-12-22');
});

test('picksInOrder keeps the order of the file; a partial fit still comes last', () => {
  const alternatives = [{ name: 'a', partialFit: true }, { name: 'b', stars: 1 }, { name: 'c', stars: 9 }];
  const names = (app) => sortedAlternatives(app).map((a) => a.name).join('');
  assert.equal(names({ alternatives }), 'cba');
  assert.equal(names({ alternatives, picksInOrder: true }), 'bca');
  assert.equal(validateApp({ ...base, picksInOrder: false }).filter((p) => p.includes('picksInOrder')).length, 1);
});

test('tools that act on a LinkedIn account: the rule stands on the page and on the card', () => {
  const senders = ['OutreachGenie Free', 'Linki', 'Meet Drake Free', 'LinkedGrow'];
  for (const app of allApps()) {
    for (const pick of (app.alternatives ?? []).filter((a) => senders.includes(a.name))) {
      assert.match(app.pageNote?.text ?? '', /^LinkedIn's user agreement forbids /, app.slug);
      assert.match(pick.facts.setupBlocker, /LinkedIn forbids automated invitations and messages and can restrict the account\./, `${app.slug}: ${pick.name}`);
    }
  }
  const names = sortedAlternatives(base).map((a) => a.name);
  assert.deepEqual(names, ['OutreachGenie Free', 'Linki', 'Meet Drake Free', 'LinkedGrow', 'Apollo.io Free']);
  // Public code under a license that limits use is not open source.
  assert.equal(isOpenSource(base.alternatives.find((a) => a.name === 'Linki')), false);
  assert.ok(!productsWithPage().some((p) => ['linkedgrow', 'outreachgenie-free'].includes(p.slug)));
});
