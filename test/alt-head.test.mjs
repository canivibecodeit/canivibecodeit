/* Title, H1 and description of /<slug>/alternatives, and the fixed group
   that keeps the previous ones (lib/alt-page.js). Run: npm test */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allApps, appsWithAlternativesPage, getApp, getProduct, productPageIndexed, productsSitemap, productsWithPage } from '../src/lib/apps.js';
import { LEGACY_HEAD_SLUGS, OPEN_SOURCE_HEAD_SLUGS } from '../src/lib/legacy-heads.js';
import { TITLE_YEAR, altHead, altSearchName, headSaysOpenSource, keepsLegacyHead, legacyAltHead } from '../src/lib/alt-page.js';

const moz = getApp('moz-pro');
const now = new Date('2026-12-21T12:00:00Z');

test('head with paid picks: real counts, the kinds of tools, the app price', () => {
  const h = altHead(moz, { name: 'Moz', seoName: 'Moz', free: 4, paid: 8, checked: '2026-08-14', now });
  assert.equal(TITLE_YEAR, false);
  assert.equal(h.title, '12 Moz alternatives: free, open-source and paid');
  assert.equal(h.h1, 'Moz alternatives: 4 free & open-source, 8 paid');
  assert.equal(
    h.description,
    '12 Moz alternatives: 4 free and open-source picks and 8 paid tools from the directory, each with its pricing and our verdict. Moz itself costs $49/mo.'
  );
});

test('with the year switched on, it shows only while the newest check is from the current year', () => {
  const at = (checked, when) => altHead(moz, { name: 'Moz', seoName: 'Moz', free: 4, paid: 8, checked, now: new Date(when), withYear: true }).title;
  assert.equal(at('2026-08-14', '2026-12-31T23:59:59Z'), '12 Moz alternatives (2026): free, open-source and paid');
  assert.equal(at('2026-08-14', '2027-01-01T00:00:00Z'), '12 Moz alternatives: free, open-source and paid');
  assert.equal(at(null, '2026-12-21T00:00:00Z'), '12 Moz alternatives: free, open-source and paid');
});

test('no paid picks: the head says free and open-source only', () => {
  const h = altHead({ ...moz, priceMonthly: null }, { name: 'Miro', seoName: 'Miro', free: 5, paid: 0, checked: '2026-08-14', now });
  assert.equal(h.title, '5 Miro alternatives: free and open-source');
  assert.equal(h.h1, 'Miro alternatives: 5 free & open-source picks');
  assert.doesNotMatch(h.description, /paid|costs/);
});

test('every page head says "free", "open source" where a pick is, never "best"', () => {
  for (const app of appsWithAlternativesPage()) {
    for (const paid of [0, 8]) {
      const h = altHead(app, { name: 'X', seoName: 'X', free: 3, paid, checked: '2026-08-01', now });
      for (const t of [h.title, h.h1]) {
        assert.match(t, /free/);
        if (headSaysOpenSource(app)) assert.match(t, /open[ -]source/);
        else assert.doesNotMatch(t, /open[ -]source/);
        assert.doesNotMatch(t, /\bbest\b/i);
      }
    }
  }
});

test('the legacy head is exactly the previous one', () => {
  const h = legacyAltHead('Moz Pro', 'Moz Pro', 4);
  assert.equal(h.title, '4 Moz Pro alternatives: free, open source, or one prompt away');
  assert.equal(h.h1, 'Moz Pro alternatives: 4 free & open-source picks');
  assert.equal(
    h.description,
    'Every real Moz Pro alternative: free tiers, open source picks, self-hosted options, and whether an AI agent can just build you one. GitHub stars and last activity checked, no pay-to-list.'
  );
});

test('the fixed group: 75 listed pages, never an app with a searchName, no page added later', () => {
  const pages = appsWithAlternativesPage();
  const kept = pages.filter(keepsLegacyHead);
  assert.equal(kept.length, 75);
  assert.equal(LEGACY_HEAD_SLUGS.size, 75);
  assert.deepEqual(kept.map((a) => a.slug).sort(), [...LEGACY_HEAD_SLUGS].sort());
  assert.ok(kept.every((a) => a.searchName === undefined));
  // Apps whose page came after the list was fixed.
  for (const slug of ['salesforce', 'snapchat', 'sonix', 'teamviewer', 'unbounce', '1password']) {
    assert.equal(keepsLegacyHead(getApp(slug)), false, slug);
  }
  // Same answer for the same slug whatever else is in the directory.
  assert.equal(keepsLegacyHead({ slug: 'miro' }), true);
  assert.equal(keepsLegacyHead({ slug: 'miro', searchName: 'Miro' }), false);
  assert.equal(keepsLegacyHead({ slug: 'moz-pro' }), false);
  for (const a of allApps()) assert.equal(keepsLegacyHead(a), keepsLegacyHead({ ...a }));
  const printed = execFileSync('node', ['scripts/print-legacy-head.mjs']).toString().trim().split('\n');
  assert.deepEqual(printed, kept.map((a) => a.slug).sort());
});

test('the page takes its title, description and H1 from the head', () => {
  const src = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(src, /const head = keepsLegacyHead\(app\)/);
  assert.match(src, /<h1>\{head\.h1\}<\/h1>/);
  assert.match(src, /const \{ title, description \} = head;/);
});

test('singular counts and a clean name in the description', () => {
  const one = altHead(moz, { name: 'Moz', seoName: 'Moz', free: 3, paid: 1, checked: null, now });
  assert.match(one.description, /3 free and open-source picks and 1 paid tool from the directory/);
  assert.doesNotMatch(one.description, /1 paid tools/);
  const uptime = getApp('uptime');
  const h = altHead(uptime, { name: altSearchName(uptime), seoName: altSearchName(uptime), free: 5, paid: 2, checked: null, now });
  assert.doesNotMatch(h.description, / \/ |paid itself/);
  assert.match(h.description, new RegExp(`${altSearchName(uptime)} itself costs`));
  for (const slug of ['testimonial-to', 'shots']) {
    const a = getApp(slug);
    const d = altHead(a, { name: altSearchName(a), seoName: altSearchName(a), free: 3, paid: 1, checked: null, now }).description;
    assert.doesNotMatch(d, / \/ /, `${slug}: ${d}`);
  }
});

test('no open-source pick: the head says "free and paid" or "free", except on the listed live pages', () => {
  const app = { slug: 'x', priceMonthly: 5, alternatives: [{ type: 'free' }] };
  const h = altHead(app, { name: 'X', seoName: 'X', free: 3, paid: 2, checked: null, now });
  assert.equal(h.title, '5 X alternatives: free and paid');
  assert.equal(h.h1, 'X alternatives: 3 free, 2 paid');
  assert.equal(h.description, '5 X alternatives: 3 free picks and 2 paid tools from the directory, each with its pricing and our verdict. X itself costs $5/mo.');
  const free = altHead(app, { name: 'X', seoName: 'X', free: 3, paid: 0, checked: null, now });
  assert.equal(free.title, '3 X alternatives: all free');
  assert.doesNotMatch(JSON.stringify([h, free]), /open[ -]source|stars/);
  assert.equal(headSaysOpenSource({ ...app, alternatives: [{ type: 'open-source' }] }), true);
  // The list holds live pages only: every one has a page, none is in the other fixed group.
  const pages = new Set(appsWithAlternativesPage().map((a) => a.slug));
  for (const slug of OPEN_SOURCE_HEAD_SLUGS) {
    assert.ok(pages.has(slug), slug);
    assert.ok(!LEGACY_HEAD_SLUGS.has(slug), slug);
  }
});

test('a free app with a paid extra: the price is named as the extra\'s, and no saving is promised', () => {
  const snap = getApp('snapchat');
  const d = altHead(snap, { name: 'Snapchat', seoName: 'Snapchat', free: 3, paid: 0, checked: null, now }).description;
  assert.match(d, /Snapchat itself is free; Snapchat\+ costs \$/);
  assert.match(readFileSync('src/pages/[slug]/alternatives.astro', 'utf8'), /saving != null && !app\.paidExtra/);
  assert.match(readFileSync('src/pages/[slug].astro', 'utf8'), /saving != null && !discontinued && !app\.paidExtra/);
});

test('a product page with the same text on both apps is reachable, not indexed, not in the sitemap', () => {
  const page = (a, b, more = []) => ({ slug: 'x', pairings: [a, b, ...more] });
  const t = { desc: 'Same.', gapVsPaid: 'Same.' };
  assert.equal(productPageIndexed(page(t, { ...t })), false);
  assert.equal(productPageIndexed(page(t, { ...t, desc: 'Other.' })), true);
  assert.equal(productPageIndexed(page(t, { ...t, gapVsPaid: 'Other.' })), true);
  assert.equal(productPageIndexed(page(t, { ...t }, [t])), true);
  assert.equal(productPageIndexed({ ...page(t, { ...t }), slug: 'peergos' }), true);
  const listed = new Set(productsSitemap().map((p) => p.slug));
  for (const p of productsWithPage()) assert.equal(listed.has(p.slug), productPageIndexed(p), p.slug);
  assert.equal(listed.has('warmbly'), false);
  assert.ok(getProduct('warmbly'));
  assert.match(readFileSync('src/pages/alternative/[slug].astro', 'utf8'), /noindex=\{!productPageIndexed\(p\)\}/);
});
