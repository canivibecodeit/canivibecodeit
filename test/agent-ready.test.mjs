/* What a program reads about the sponsor offer: the structured data on
   /sponsor, /llms.txt and the names of the buttons. Run: npm test */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { llmsText } from '../src/lib/llms.js';
import { FILE_NAMES, numbers } from '../src/lib/open-data.js';
import { getApp } from '../src/lib/apps.js';
import { offerDescription, offerLd, RENEWS, STEPS, terms } from '../src/lib/sponsor-offer.js';
import { SLOT_IDS, slotSide, sponsorPriceCents, usd } from '../src/lib/sponsors.js';

const page = readFileSync('src/pages/sponsor/index.astro', 'utf8');
const states = { L1: 'live', R2: 'reserved' };
const board = () => {
  const slots = SLOT_IDS.map((id) => ({
    id, side: slotSide(id), state: states[id] ?? 'open', priceCents: sponsorPriceCents(),
    sponsor: states[id] === 'live' ? { name: 'Acme Rockets', tagline: 'Up', url: 'https://acme.test', logoUrl: null } : null,
  }));
  return { slots, open: slots.filter((s) => s.state === 'open') };
};

const before = { ...process.env };
const FLAGS = ['BUILDS_LIVE', 'STUDIES_LIVE', 'BUILDGAMES_LIVE', 'SPONSOR_PRICE_CENTS'];
afterEach(() => {
  for (const k of FLAGS) {
    if (before[k] === undefined) delete process.env[k];
    else process.env[k] = before[k];
  }
});

test('structured data: one monthly offer per slot, price from config, availability from the board', () => {
  process.env.SPONSOR_PRICE_CENTS = '123450';
  const ld = offerLd(board());
  assert.equal(ld['@type'], 'Service');
  assert.deepEqual(ld.offers.map((o) => o.url), SLOT_IDS.map((id) => `https://canivibecodeit.com/sponsor#slot-${id}`));
  const by = Object.fromEntries(ld.offers.map((o) => [o.url.split('#slot-')[1], o]));
  assert.equal(by.L1.availability, 'https://schema.org/SoldOut');
  assert.equal(by.R2.availability, 'https://schema.org/OutOfStock');
  assert.equal(by.L2.availability, 'https://schema.org/InStock');
  for (const o of ld.offers) {
    assert.equal(o.price, 1234.5);
    assert.equal(o.priceCurrency, 'USD');
    assert.equal(o.priceSpecification.price, 1234.5);
    assert.deepEqual(o.priceSpecification.referenceQuantity, { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' });
  }
  assert.doesNotMatch(JSON.stringify(ld), /rating|review/i);
  assert.doesNotMatch(JSON.stringify(ld), /acme/i, 'who has a slot is not part of the offer');
});

test('the page prints the shared texts, and the anchors and names lead to its slots', () => {
  assert.match(page, /jsonld=\{\[offerLd\(board\)\]\}/);
  for (const part of ['{RENEWS}', '{terms()}', 'STEPS.map(', 'offerDescription()']) assert.ok(page.includes(part), part);
  assert.ok(page.includes('id={`slot-${slot.id}`}'));
  assert.ok(page.includes('aria-labelledby={`take-${slot.id} slot-${slot.id}`}'));
  assert.ok(page.includes('id={`take-${slot.id}`}'));
  const card = readFileSync('src/components/SponsorCard.astro', 'utf8');
  assert.ok(card.includes('<span id={`rail-${slot.id}`} hidden>slot {slot.id}</span>'));
  assert.ok(card.includes('aria-labelledby={`rail-take-${slot.id} rail-${slot.id}`}'));
});

test('/llms.txt carries the price, the terms, the open slots and the real numbers', () => {
  process.env.SPONSOR_PRICE_CENTS = '123400';
  const text = llmsText(board());
  assert.match(text, /^# Can I Vibecode It\?\n\n> /);
  assert.ok(text.includes('The same form is usually linked in the email'));
  for (const part of [offerDescription(), terms(), ...STEPS.map((s) => s.body)]) assert.ok(text.includes(part), part);
  assert.ok(text.includes(usd(123400)));
  assert.doesNotMatch(text, /\$1,000\b/);
  assert.ok(terms().includes(RENEWS.split('. ')[1]));
  assert.match(text, /Open now: L2, L3, L4, L5, R1, R3, R4, R5 \(8 of 10\)\./);
  assert.ok(text.includes(numbers().apps.toLocaleString('en-US')));
  for (const f of FILE_NAMES) assert.ok(text.includes(`https://canivibecodeit.com/data/${f})`), f);
  const full = board();
  assert.match(llmsText({ slots: full.slots, open: [] }), /Open now: none \(0 of 10\)\./);
});

test('/llms.txt links only to pages that exist, and to none that is switched off', () => {
  for (const k of FLAGS.slice(0, 3)) process.env[k] = '1';
  const paths = (text) => [...text.matchAll(/\]\(https:\/\/canivibecodeit\.com(\/[^)]*)\)/g)].map((m) => m[1]);
  const all = paths(llmsText(board()));
  assert.ok(all.includes('/builds') && all.includes('/studies'));
  for (const p of all) {
    if (p.startsWith('/data/')) continue;
    const app = getApp(p.split('/')[1]);
    const file = app ? p.replace(`/${app.slug}`, '/[slug]') : p === '/' ? '/index' : p;
    assert.ok(existsSync(`src/pages${file}.astro`) || existsSync(`src/pages${file}/index.astro`), p);
  }
  for (const k of FLAGS.slice(0, 3)) delete process.env[k];
  const few = paths(llmsText(board()));
  for (const p of ['/builds', '/studies', '/thebuildgames/results']) assert.ok(!few.includes(p), p);
});
