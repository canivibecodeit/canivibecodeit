/* The /compare/<a>-vs-<b> pages: two apps side by side, built from
   data/compare (the deciding questions, limits and moving, each answer with
   its source and the day it was checked) and data/apps (plans, verdicts, free
   picks). Every sentence is a fixed pattern; nothing is written per page and
   no side is ever named the winner. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { altSearchName } from './alt-page.js';
import { verdictSentence } from './app-faq.js';
import { formatUsd, getApp, isClosedToNew, isGone, isRepurposed, productSlug, sortedAlternatives } from './apps.js';
import { newestDay } from './freshness.js';
import { conditions as priceConditions, planPriceWord, priceInWords } from './plan-facts.js';

const DATA_DIR = process.env.COMPARE_DIR || path.resolve('data/compare');

let cache;
export function allPairs() {
  if (!cache) {
    cache = readdirSync(DATA_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => JSON.parse(readFileSync(path.join(DATA_DIR, f), 'utf8')));
  }
  return cache;
}

/* ---------- which pairs have a page ---------- */

export const MIN_DIFFERENCES = 6;
// Plan tables checked before this day are too old to put side by side.
export const PLAN_TABLES_SINCE = '2026-12-01';

// An answer read on the vendor's page. Null is "not confirmed"; `notStated` is
// a page that was read and does not say it, which is no "no" either.
export const isAnswer = (x) => Boolean(x) && x.notStated !== true;

// Questions answered for both apps, and those of them whose answers differ.
export const confirmed = (pair) => pair.questions.filter((q) => isAnswer(q.a) && isAnswer(q.b));
export const differences = (pair) => confirmed(pair).filter((q) => q.difference !== false);

const onSale = (app) => app && !isGone(app) && !isClosedToNew(app) && !isRepurposed(app);
const freshPlans = (app, since) => app.pricing?.tiers?.length > 0 && app.pricing.tiersCheckedOn >= since;

/* A short fingerprint of what a reader sees of a plan table: the plans' names,
   prices, units and price conditions, in any order. Other limits and notes do
   not count. */
const prints = new WeakMap();
export function tablePrint(pricing) {
  if (!pricing) return null;
  if (!prints.has(pricing)) {
    const price = (v) => [v?.monthly ?? null, v?.annualPerMonth ?? null];
    const rows = (pricing.tiers ?? []).map((t) => JSON.stringify([t.name, ...price(t), t.once ?? null, ...price(t.vendorPrice), t.per ?? null, t.unit ?? null, t.minSeats ?? null, t.promo ?? null, priceInWords(t)])).sort();
    prints.set(pricing, createHash('sha256').update(JSON.stringify([pricing.convertedFrom ?? 'USD', rows])).digest('hex').slice(0, 12));
  }
  return prints.get(pricing);
}

// The apps of a pair whose plan table is another one than at the review.
export const changedTables = (pair, app = getApp) =>
  ['a', 'b'].filter((s) => tablePrint(app(pair[s])?.pricing) !== pair.reviewedTables?.[s]).map((s) => pair[s]);

/* The gate: somebody compared the pair's text with both plan tables and wrote
   down the day (`reviewedOn`) and the tables (`reviewedTables`), both apps are
   still sold, enough questions are confirmed for both with different answers,
   each side has a reason to pick it, and both plan tables are recent. A new
   page also needs today's tables to be the reviewed ones; one that was live
   (`liveSince`) stays up when they change and says so. No page switches itself
   on by date. A pair that fails has no page, no link and no sitemap entry. */
export function isLive(pair, { since = PLAN_TABLES_SINCE, app = getApp } = {}) {
  const both = [app(pair.a), app(pair.b)];
  return (
    Boolean(pair.reviewedOn) &&
    !pair.removedOn &&
    both.every(onSale) &&
    differences(pair).length >= MIN_DIFFERENCES &&
    pair.chooseA.length > 0 &&
    pair.chooseB.length > 0 &&
    both.every((a) => freshPlans(a, since)) &&
    (Boolean(pair.liveSince) || changedTables(pair, app).length === 0)
  );
}

export const livePairs = () => allPairs().filter((p) => isLive(p));

/* A live page stays when its plan tables age. From this many days on it says
   so above the prices; the validator warns before that. */
export const OLD_TABLE_DAYS = 120;
export const WARN_TABLE_DAYS = 90;
export const daysSince = (day, now = new Date()) => Math.floor((now - new Date(`${day}T00:00:00Z`)) / 86400000);
export function oldTableDay(pair, now = new Date()) {
  const day = [pair.a, pair.b].map((s) => getApp(s).pricing.tiersCheckedOn).sort()[0];
  return daysSince(day, now) >= OLD_TABLE_DAYS ? day : null;
}

/* ---------- addresses and names ---------- */

export const pairSlug = (pair) => `${pair.a}-vs-${pair.b}`;
export const pairPath = (pair) => `/compare/${pairSlug(pair)}`;

/* The live pair behind an address, and whether the address has the two apps in
   the other order (the page then redirects to the one address of the pair). */
export function findPair(param, pairs = livePairs()) {
  const pair = pairs.find((p) => pairSlug(p) === param);
  if (pair) return { pair, reversed: false };
  const other = pairs.find((p) => `${p.b}-vs-${p.a}` === param);
  return other ? { pair: other, reversed: true } : null;
}

// A page that was taken off on purpose: its address leads to the list.
export const wasRemoved = (param, pairs = allPairs()) =>
  pairs.some((p) => p.removedOn && (pairSlug(p) === param || `${p.b}-vs-${p.a}` === param));

// The short name each app is known by.
export function pairNames(pair) {
  const name = (side) => pair.names?.[side] ?? altSearchName(getApp(pair[side]));
  return { a: name('a'), b: name('b') };
}
export function pairLabel(pair) {
  const { a, b } = pairNames(pair);
  return `${a} vs ${b}`;
}

/* The comparisons an app takes part in, for one line on its own pages. */
export const comparisonLinks = (slug) =>
  livePairs().filter((p) => p.a === slug || p.b === slug).map((p) => ({ href: pairPath(p), label: pairLabel(p) }));

/* ---------- head ---------- */

export function pairHead(pair) {
  const { a, b } = pairNames(pair);
  const n = differences(pair).length;
  return {
    title: `${a} vs ${b}: ${n} differences, checked`,
    h1: `${a} vs ${b}`,
    description: `${a} or ${b}? ${n} differences with a source for every answer, both price lists, the limits to know first, and how to move from one to the other.`,
  };
}

/* ---------- which should I pick ---------- */

/* The conditions for one side, the one that concerns most buyers first. Each
   rests on questions confirmed for both apps (validate-compare.js). */
export const conditions = (pair, side) => (side === 'a' ? pair.chooseA : pair.chooseB).map((c) => c.condition);

// One sentence with the first condition of each side.
export function pickSentence(pair) {
  const names = pairNames(pair);
  return `Pick ${names.a} if ${conditions(pair, 'a')[0]}; pick ${names.b} if ${conditions(pair, 'b')[0]}.`;
}

/* ---------- moving, rebuilding ---------- */

const endSentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/* Both directions as the page prints them; `known` is false when neither is
   confirmed, and the question then stays out of the FAQPage data. */
export function movingLines(pair) {
  const { a, b } = pairNames(pair);
  const line = (from, to, x) => ({ label: `${from} to ${to}:`, text: x ? endSentence(x.value) : 'not confirmed.', url: x?.url ?? null });
  const lines = [line(a, b, pair.moving.aToB), line(b, a, pair.moving.bToA)];
  return { lines, known: Boolean(pair.moving.aToB || pair.moving.bToA) };
}

export function rebuildLines(pair) {
  const names = pairNames(pair);
  return ['a', 'b'].map((side) => {
    const app = getApp(pair[side]);
    return { app, label: `${names[side]}:`, text: verdictSentence(app, { where: 'on its page' }) };
  });
}

/* ---------- plans ---------- */

export const PLAN_ROWS_MAX = 8;

const CURRENCY_SIGN = { EUR: '€', GBP: '£' };
const CURRENCY_NAME = { EUR: 'euros', GBP: 'British pounds' };

/* A vendor that bills in another currency: the page prints the vendor's own
   amounts (`vendorPrice` on each row of the table), never our conversion next
   to a dollar price. Null for a vendor that sells in dollars. */
export function ownCurrency(app) {
  const code = app.pricing?.convertedFrom;
  if (!code) return null;
  return { code, sign: CURRENCY_SIGN[code] ?? `${code} `, name: CURRENCY_NAME[code] ?? code };
}

/* One cell of the plan table, in words a visitor understands. `field` is
   'monthly' or 'annualPerMonth'. */
export function planPrice(app, t, field) {
  if (t.once > 0) return field === 'monthly' ? `$${formatUsd(t.once, { grouped: true })} once` : 'one payment';
  if (t.kind === 'usage') return 'billed by use';
  if (t[field] === 0 || (t.monthly === 0 && t[field] == null)) return 'free';
  if (t.monthly == null && t.annualPerMonth == null) return planPriceWord(t);
  if (t[field] == null) return field === 'monthly' ? 'yearly only' : 'no yearly price';
  const own = ownCurrency(app);
  const n = own ? t.vendorPrice?.[field] : t[field];
  if (n == null) return `in ${own.name}`;
  return `${own?.sign ?? '$'}${formatUsd(n, { grouped: true })}${t.per === 'user' ? ' per user' : ''}`;
}

/* The price cells of a row: one wide cell when the vendor's price fits neither
   column ("$179,000 a year for 801 to 1,000 users"), else monthly and yearly. */
export const priceCells = (app, t) => {
  const words = priceInWords(t);
  return words ? [words] : [planPrice(app, t, 'monthly'), planPrice(app, t, 'annualPerMonth')];
};

// What has to stand with a plan's price: "at least 3 seats", "first-year price".
export const planConditions = (app, t) => priceConditions(app, t).filter(Boolean).join(', ');

/* ---------- free picks ---------- */

const PICKS_MAX = 6;

/* Free picks for either app: the ones on both lists first, then each app's
   own first picks in turn. `standsIn` says for which of the two. The free
   edition of one of the two is left out: it replaces neither. */
export function freePicks(pair) {
  const names = pairNames(pair);
  const own = (p) => [names.a, names.b].some((n) => `${p.name} `.startsWith(`${n} `));
  const [la, lb] = [pair.a, pair.b].map((s) => sortedAlternatives(getApp(s)).filter((p) => !own(p)));
  const key = (p) => productSlug(p.name, p.url);
  const inB = new Set(lb.map(key));
  const shared = la.filter((p) => inB.has(key(p)));
  const sharedKeys = new Set(shared.map(key));
  const [onlyA, onlyB] = [la, lb].map((l) => l.filter((p) => !sharedKeys.has(key(p))));
  const rest = [];
  for (let i = 0; i < Math.max(onlyA.length, onlyB.length); i++) {
    if (onlyA[i]) rest.push({ pick: onlyA[i], standsIn: names.a });
    if (onlyB[i]) rest.push({ pick: onlyB[i], standsIn: names.b });
  }
  const seen = new Set();
  return [...shared.map((pick) => ({ pick, standsIn: 'both' })), ...rest]
    .filter(({ pick }) => !seen.has(key(pick)) && seen.add(key(pick)))
    .slice(0, PICKS_MAX);
}

// The heading says what the list holds.
export function freePicksTitle(pair, picks = freePicks(pair)) {
  const names = pairNames(pair);
  const kinds = new Set(picks.map((x) => x.standsIn));
  if (kinds.size === 1) return kinds.has('both') ? `Free picks that can replace ${names.a} and ${names.b}` : `Free picks for ${[...kinds][0]}`;
  return `Free picks for ${names.a} or ${names.b}`;
}

/* ---------- check dates ---------- */

const answerDays = (pair) =>
  [
    ...pair.questions.flatMap((q) => [q.a, q.b]),
    ...pair.limits.a,
    ...pair.limits.b,
    pair.moving.aToB,
    pair.moving.bToA,
  ].filter(Boolean).map((x) => x.checkedOn);

export const answersLastChecked = (pair, now) => newestDay(answerDays(pair), now);

/* The newest real check of anything on the page, for the sitemap. */
export function pairLastChecked(pair, now) {
  return newestDay([...answerDays(pair), ...[pair.a, pair.b].map((s) => getApp(s).pricing?.tiersCheckedOn)], now);
}
