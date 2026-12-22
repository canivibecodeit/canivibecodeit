/* The /compare/<a>-vs-<b> pages: two apps side by side, built from
   data/compare (the deciding questions, limits and moving, each answer with
   its source and the day it was checked) and data/apps (plans, verdicts, free
   picks). Every sentence is a fixed pattern; nothing is written per page and
   no side is ever named the winner. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { altSearchName } from './alt-page.js';
import { verdictSentence } from './app-faq.js';
import { getApp, isClosedToNew, isGone, isRepurposed, productSlug, sortedAlternatives } from './apps.js';
import { newestDay } from './freshness.js';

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

// Questions answered for both apps, and those of them whose answers differ.
export const confirmed = (pair) => pair.questions.filter((q) => q.a && q.b);
export const differences = (pair) => confirmed(pair).filter((q) => q.difference !== false);

const onSale = (app) => app && !isGone(app) && !isClosedToNew(app) && !isRepurposed(app);
const freshPlans = (app, since) => app.pricing?.tiers?.length > 0 && app.pricing.tiersCheckedOn >= since;

/* The gate: both apps are still sold, enough questions are confirmed for both
   with different answers, and both plan tables are recent. A pair that fails
   has no page, no link and no sitemap entry; it switches on when the data is
   there. */
export function isLive(pair, { since = PLAN_TABLES_SINCE, app = getApp } = {}) {
  const both = [app(pair.a), app(pair.b)];
  return both.every(onSale) && differences(pair).length >= MIN_DIFFERENCES && both.every((a) => freshPlans(a, since));
}

export const livePairs = () => allPairs().filter((p) => isLive(p));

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

/* The conditions for one side. `open` marks a condition whose answer is not
   confirmed for the other app: the page then says so, and never that the
   other app lacks it. */
export function conditions(pair, side) {
  const other = side === 'a' ? 'b' : 'a';
  return (side === 'a' ? pair.chooseA : pair.chooseB).map((c) => ({
    text: c.condition,
    open: c.questions.some((n) => !pair.questions[n - 1][other]),
  }));
}
export const openRemark = (otherName) => `(not confirmed for ${otherName})`;

/* One sentence with the first condition of each side, one that is confirmed
   for both apps where there is one. */
export function pickSentence(pair) {
  const names = pairNames(pair);
  const part = (side, other) => {
    const list = conditions(pair, side);
    const c = list.find((x) => !x.open) ?? list[0];
    return `${names[side]} if ${c.text}${c.open ? ` ${openRemark(names[other])}` : ''}`;
  };
  return `Pick ${part('a', 'b')}; pick ${part('b', 'a')}.`;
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
