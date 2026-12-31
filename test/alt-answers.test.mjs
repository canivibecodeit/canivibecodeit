/* First sentence and free-alternative answer of /<slug>/alternatives
   (lib/alt-page.js). Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allApps, appsWithAlternativesPage, sortedAlternatives } from '../src/lib/apps.js';
import { altIntro, altSearchName, freeAlternativeAnswer, paidAlternatives } from '../src/lib/alt-page.js';
import { alternativesLastChecked } from '../src/lib/freshness.js';

const pick = (name, more = {}) => ({ name, type: 'open-source', platforms: ['web', 'macos'], facts: { license: 'MIT' }, ...more });
const picks = ['A', 'B', 'C', 'D'].map((n) => pick(n));
const app = (more) => ({ name: 'Thing', priceMonthly: 20, pricing: { unit: 'per-seat', plan: 'Pro' }, ...more });
const intro = (a, paid = 8, list = picks) => altIntro(a, { name: 'Thing', picks: list, paid });

test('first sentence: the picks, the price and the number of paid tools', () => {
  assert.equal(intro(app()), 'Free alternatives to Thing include A, B and C; Thing itself costs $20 per user a month, and this page also lists 8 paid alternatives.');
  assert.equal(intro(app(), 1, picks.slice(0, 2)), 'Free alternatives to Thing include A and B; Thing itself costs $20 per user a month, and this page also lists 1 paid alternative.');
  assert.equal(intro(app(), 0), 'Free alternatives to Thing include A, B and C; Thing itself costs $20 per user a month.');
});

test('first sentence: no price, and products that are gone, replaced or closed to new customers', () => {
  const none = app({ priceMonthly: null, pricing: {} });
  assert.equal(intro(none), 'Free alternatives to Thing include A, B and C; this page also lists 8 paid alternatives.');
  assert.equal(intro(none, 0), 'Free alternatives to Thing include A, B and C.');
  assert.match(intro(app({ discontinued: 'shut down' })), /; Thing itself, once \$20 a month, is no longer available, and /);
  assert.match(intro(app({ discontinued: 'shut down', priceMonthly: null })), /include A, B and C; this page also lists 8 paid alternatives\.$/);
  assert.match(intro(app({ productChangedOn: '2026-12-01' })), /; Thing itself was last seen at \$20 a month, and /);
  assert.match(intro(app({ salesEndedOn: '2026-12-01' })), /; Thing itself costs existing customers \$20 per user a month, and /);
});

test('free alternative answer: licence and platforms per pick, each product once', () => {
  assert.equal(
    freeAlternativeAnswer({
      name: 'Thing',
      checked: '2026-12-21',
      picks: [
        pick('A'),
        pick('A', { facts: undefined }),
        pick('B', { type: 'free', facts: { license: 'proprietary-free' }, platforms: ['ios', 'cli'] }),
        pick('C', { facts: undefined, platforms: [] }),
        pick('D'),
      ],
    }),
    'Free alternatives to Thing include A (MIT; web, macOS), B (free, closed source; iOS, command line) and C (open source). This page lists 1 more. Last checked 2026-12-21.'
  );
});

test('all alternatives pages: both sentences are whole and never say "best"', () => {
  const apps = allApps();
  for (const a of appsWithAlternativesPage()) {
    const list = sortedAlternatives(a);
    const name = altSearchName(a);
    const paid = paidAlternatives(a, apps).length;
    const first = altIntro(a, { name, picks: list, paid });
    const answer = freeAlternativeAnswer({ name, picks: list, checked: alternativesLastChecked(a) });
    for (const t of [first, answer]) {
      // the app's own free edition is called "self-hosted Hermes Agent"
      const own = list[0].name === name ? 'self-hosted ' : '';
      assert.ok(t.startsWith(`Free alternatives to ${name} include ${own}${list[0].name}`), a.slug);
      assert.doesNotMatch(t, /undefined|null|NaN|\.\.| [,.;]| {2}|\(\)|\(;|\bbest\b/, `${a.slug}: ${t}`);
      assert.match(t, /\.$/);
    }
    assert.equal(/this page also lists/.test(first), paid > 0, a.slug);
  }
});
