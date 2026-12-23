/* Free picks that change: one with a closing day is listed last with the date
   and is gone after it; one with a new name uses that name everywhere. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allApps, alternativeProducts, dropClosedPicks, formatDay, getApp, getProduct, isOpenPick, productPageLink, productSlug, sortedAlternatives } from '../src/lib/apps.js';
import { HUB_GROUPS } from '../src/lib/category-hub-groups.js';
import { PATH_REDIRECTS } from '../src/lib/path-redirects.js';
import { OTHER_NAMES, RENAMED_PICKS, formerName, newNameFor } from '../src/lib/renamed-picks.js';
import { validateApp } from '../src/lib/validate-app.js';

const at = (day) => Date.parse(`${day}T12:00:00Z`);
const picks = allApps().flatMap((app) => (app.alternatives ?? []).map((alt) => ({ app, alt })));
const closing = picks.filter(({ alt }) => alt.closesOn);

test('a closing pick stays until the end of its last day and is gone the day after', () => {
  const alt = { name: 'x', closesOn: '2027-06-30' };
  assert.equal(isOpenPick(alt, at('2027-06-30')), true);
  assert.equal(isOpenPick(alt, at('2027-07-01')), false);
  assert.equal(isOpenPick({ name: 'y' }, at('2099-01-01')), true);
  const [app] = dropClosedPicks([{ alternatives: [alt, { name: 'y' }] }], at('2027-07-01'));
  assert.deepEqual(app.alternatives.map((a) => a.name), ['y']);
});

test('a closing pick comes last, after partial fits and whatever its stars', () => {
  const alternatives = [{ name: 'a', stars: 99, closesOn: '2027-06-30' }, { name: 'b', stars: 1, partialFit: true }, { name: 'c', stars: null }];
  assert.deepEqual(sortedAlternatives({ alternatives }).map((a) => a.name), ['c', 'b', 'a']);
  for (const { app, alt } of closing) assert.equal(sortedAlternatives(app).at(-1), alt, app.slug);
});

test('the pages with a closing pick keep enough picks without it', () => {
  for (const { app } of closing) assert.ok(app.alternatives.filter((a) => !a.closesOn).length >= 3, app.slug);
});

test('closesOn and its source are checked', () => {
  const app = getApp('todoist');
  const last = (over) => validateApp({ ...app, alternatives: app.alternatives.map((a, i) => (i < app.alternatives.length - 1 ? a : { ...a, ...over })) });
  const good = { closesOn: '2027-06-30', closesSource: 'https://example.com/closing', checkedOn: '2026-12-23' };
  assert.deepEqual(last(good), []);
  for (const over of [{ closesOn: '2027-06-31' }, { closesOn: null }, { closesSource: undefined }, { closesSource: 'http://example.com/' }, { closesOn: '2026-12-23' }]) {
    assert.ok(last({ ...good, ...over }).some((p) => /clos/.test(p)), JSON.stringify(over));
  }
  const first = { ...app, alternatives: app.alternatives.map((a, i) => (i ? a : { ...a, ...good })) };
  assert.ok(validateApp({ ...first, alternatives: [...first.alternatives, { ...app.alternatives[0], name: 'z', url: 'https://example.com/z' }] }).some((p) => p.includes('end of the list')));
});

test('no guide lists a closing pick', () => {
  const closes = new Set(closing.map(({ app, alt }) => `${alt.name}|${app.slug}`));
  for (const { groups } of Object.values(HUB_GROUPS)) for (const [, list] of groups) for (const [name, vs] of list) assert.ok(!closes.has(`${name}|${vs}`), name);
});

test('the date is written like the notes on closing apps', () => {
  assert.equal(formatDay('2027-03-01'), 'March 1, 2027');
});

test('an old name is refused, in the picks, the rejected ones and the prior art', () => {
  assert.equal(newNameFor('notebooklm'), 'Gemini Notebook');
  assert.equal(newNameFor('Toggl Track'), 'Toggl Free');
  assert.equal(newNameFor('Clockify Free'), null);
  const app = getApp('todoist');
  for (const { old } of [...RENAMED_PICKS, ...OTHER_NAMES]) {
    const first = { ...app.alternatives[0], name: old };
    assert.ok(validateApp({ ...app, alternatives: [first, ...app.alternatives.slice(1)] }).some((p) => p.includes('is called')), old);
    assert.ok(validateApp({ ...app, rejectedAlternatives: [{ name: old, url: null, desc: 'x' }] }).some((p) => p.includes('is called')), old);
    assert.ok(validateApp({ ...app, priorArt: [{ name: old, url: 'https://example.com' }] }).some((p) => p.includes('is called')), old);
  }
});

test('a new name is in use, and the old address of its page still leads there', () => {
  const plain = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  for (const { old, name, was, slug } of RENAMED_PICKS) {
    assert.ok(picks.some(({ alt }) => alt.name === name), name);
    assert.equal(formerName(name), was);
    const now = productSlug(name, 'https://example.com');
    if (slug) assert.equal(now, slug);
    else assert.equal(PATH_REDIRECTS[`/alternative/${plain(old)}`], `/alternative/${now}`);
  }
  for (const [from, to] of Object.entries(PATH_REDIRECTS)) {
    if (to.startsWith('/alternative/')) assert.ok(getProduct(to.slice('/alternative/'.length)), `${from} -> ${to}`);
  }
});

test('hosted free picks: one name has one address and one type', () => {
  const seen = new Map();
  for (const { app, alt } of picks) {
    if (alt.type !== 'free') continue;
    const key = productSlug(alt.name, alt.url);
    const line = `${alt.name} ${alt.url}`;
    if (!seen.has(key)) seen.set(key, line);
    assert.equal(line, seen.get(key), app.slug);
  }
});

test('RSS.com Free has one name and no page of its own yet', () => {
  assert.equal(alternativeProducts().find((p) => p.slug === 'rss-com-free').pairings.length, 2);
  assert.equal(productPageLink('RSS.com Free', 'https://rss.com'), null);
});
