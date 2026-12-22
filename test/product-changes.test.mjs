/* Products that closed, were renamed or changed their plans, as the vendors'
   pages read on 22 December 2026. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, getApp, isClosedToNew, isGone, priceLabel, sortedAlternatives, yearlySaving } from '../src/lib/apps.js';
import { altSearchName, keepsLegacyHead, legacyAltHead } from '../src/lib/alt-page.js';

test('closed products: past price, and the check date of that price stays', () => {
  assert.equal(priceLabel(getApp('rows')), 'was $8/mo');
  assert.equal(priceLabel(getApp('mealime-pro')), 'was $2.99/mo');
  for (const slug of ['rows', 'mealime-pro']) {
    assert.equal(isGone(getApp(slug)), true);
    assert.equal(getApp(slug).pricing.checkedOn, '2026-07-31');
    assert.match(getApp(slug).whyPeopleStillPay, /^People paid for /);
  }
});

test('no longer sold to new customers, still running: dated, with a note', () => {
  for (const [slug, day] of [['lemon-squeezy', '2026-11-16'], ['timeular', '2026-09-23'], ['groove', '2026-11-20']]) {
    const app = getApp(slug);
    assert.equal(app.salesEndedOn, day);
    assert.equal(isClosedToNew(app), true);
    assert.match(app.statusNote.text, /closed to new/);
  }
});

test('Groove stays the product reviewed: name, site and last known price, no year for the move', () => {
  const g = getApp('groove');
  assert.deepEqual([g.name, g.domain, g.priceMonthly, g.pricing.checkedOn], ['Groove', 'groovehq.com', 20, '2026-07-31']);
  assert.match(g.pricing.plan, /existing customers only/);
  assert.match(g.statusNote.text, /move to Helply by April 1 /);
  assert.doesNotMatch(g.statusNote.text, /20\d\d/);
});

test('renamed products: the known name first, and the alternatives page uses it', () => {
  for (const [slug, name] of [['cursor', 'Cursor / Grok Build'], ['windsurf', 'Windsurf / Devin Desktop'], ['home-assistant-cloud', 'Home Assistant Cloud / Home Assistant Link']]) {
    const app = getApp(slug);
    assert.equal(app.name, name);
    assert.equal(app.searchName, undefined);
    assert.equal(altSearchName(app), name.split(' / ')[0]);
    assert.ok(app.statusNote.text.includes(name.split(' / ')[1]), slug);
  }
});

test('/cursor/alternatives keeps its head', () => {
  const app = getApp('cursor');
  assert.equal(keepsLegacyHead(app), true);
  assert.deepEqual(legacyAltHead(altSearchName(app), altSearchName(app), sortedAlternatives(app).length), {
    title: '5 Cursor alternatives: free, open source, or one prompt away',
    h1: 'Cursor alternatives: 5 free & open-source picks',
    description:
      'Every real Cursor alternative: free tiers, open source picks, self-hosted options, and whether an AI agent can just build you one. GitHub stars and last activity checked, no pay-to-list.',
  });
});

test('headline prices and their plans', () => {
  for (const [slug, price, plan, unit] of [
    ['cursor', 30, 'Premium (The X Subscription)', 'flat'],
    ['windsurf', 20, 'Pro', 'flat'],
    ['vimeo', 40, 'Core', 'flat'],
    ['basecamp', 79, 'Pro', 'flat'],
    ['clickup', 12, 'Core', 'per-seat'],
    ['audible-premium-plus', 14.95, 'Premium', 'flat'],
    ['home-assistant-cloud', 6.5, 'Home Assistant Link', 'flat'],
  ]) {
    const { priceMonthly, pricing } = getApp(slug);
    assert.deepEqual([priceMonthly, pricing.plan, pricing.unit], [price, plan, unit], slug);
    // The headline is a plan in the table, at the same price.
    assert.ok(pricing.tiers.some((t) => plan.startsWith(t.name) && t.monthly === price), slug);
  }
});

test('Basecamp charges per package: no text says per user', () => {
  const text = readFileSync('data/apps/basecamp.json', 'utf8').replace('There are no per-user fees.', '');
  assert.doesNotMatch(text, /per[- ]user|per[- ]seat|\$15\b|"user"/i);
});

test('ClickUp: 200 folders per space on Core, and the Max plan', () => {
  const tiers = getApp('clickup').pricing.tiers;
  assert.match(tiers.find((t) => t.name === 'Core').limits, /up to 200 folders and subfolders per space/);
  const max = tiers.find((t) => t.name === 'Max');
  assert.deepEqual([max.monthly, max.annualPerMonth], [120, 100]);
});

test('Windsurf and Devin are one plan now, so not rivals', () => {
  assert.ok(!getApp('devin').competitorSlugs.includes('windsurf'));
  assert.ok(!getApp('windsurf').competitorSlugs.includes('devin'));
});

test('second part of the check: closed, closing, renamed, replaced', () => {
  for (const slug of ['june', 'stencil', 'subsignal', 'rise-calendar', 'relay-app']) assert.equal(isGone(getApp(slug)), true, slug);
  assert.doesNotMatch(getApp('relay-app').discontinued, /announced|close /);
  for (const slug of ['lex', 'tallymeter']) assert.equal(isClosedToNew(getApp(slug)), true, slug);
  // Twist closes on March 1, 2027; its page still shows both plans and does
  // not say that sales have ended.
  assert.match(getApp('twist').statusNote.text, /closes on March 1, 2027/);
  assert.equal(isClosedToNew(getApp('twist')), false);
  for (const [slug, name] of [
    ['cronitor', 'Cronitor / Monitor.io'], ['coda', 'Coda / Superhuman Docs'], ['dreamstudio', 'DreamStudio / Brand Studio'],
    ['contentking', 'ContentKing / Conductor Monitoring'], ['afforai', 'Afforai / Logically'], ['parabola', 'Parabola / Prowork'],
    ['podcastle', 'Podcastle / Async'], ['meetrecord', 'MeetRecord / Outdoo'], ['mighty-networks', 'Mighty Networks / Mighty'],
    ['transifex', 'Transifex / XTM Transifex'], ['skribbl', 'Skribbl / Wayari'],
  ]) {
    assert.equal(getApp(slug).name, name);
    assert.ok(getApp(slug).statusNote.text.includes(name.split(' / ')[1]), slug);
  }
  for (const [slug, price] of [['rytr', 9], ['adal', 20], ['letterdrop', null], ['writesonic', 20]]) {
    assert.equal(getApp(slug).priceMonthly, price, slug); // the product reviewed, never the new one
    assert.equal(typeof getApp(slug).productChangedOn, 'string', slug);
  }
});

test('Pipedream: the last price of Workflows, not the price of Connect', () => {
  const p = getApp('pipedream');
  assert.deepEqual([p.priceMonthly, p.pricing.checkedOn, p.productChangedOn], [29, '2026-07-31', '2026-12-17']);
  // no customer is left who pays it: every subscription is refunded
  assert.equal(priceLabel(p), 'was $29/mo');
  assert.ok(!p.pricing.tiers.some((t) => /connect|startup/i.test(t.name)));
  for (const slug of ['pipedream', 'writesonic']) {
    assert.ok(!allApps().some((a) => [...(a.competitorSlugs ?? []), ...(a.relatedSlugs ?? [])].includes(slug)), slug);
    assert.equal(yearlySaving(getApp(slug)), null, slug);
  }
});

test('corrected entries', () => {
  assert.deepEqual([getApp('grist').domain, getApp('gojo').domain], ['getgrist.com', 'trygojo.com']);
  assert.deepEqual([getApp('screen-studio').priceMonthly, getApp('devin').priceMonthly, getApp('tana').priceMonthly], [29, 20, 18]);
  assert.doesNotMatch(readFileSync('data/apps/screen-studio.json', 'utf8'), /lifetime/i);
  assert.doesNotMatch(readFileSync('data/apps/vimeo.json', 'utf8'), /pay-per-view/);
  assert.doesNotMatch(readFileSync('data/apps/grist.json', 'utf8'), /\/\/grist\.org/);
});
