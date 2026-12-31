/* The /compare/<a>-vs-<b> pages: two apps side by side, built from
   data/compare (what each app is for, the deciding questions, reasons, limits
   and moving, each answer with its source and the day it was checked) and
   data/apps (plans, verdicts, free picks). What a team pays is worked out here
   from the plan tables. No side is ever named the winner. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { altSearchName } from './alt-page.js';
import { formatUsd, getApp, isClosedToNew, isGone, isRepurposed, productSlug, sortedAlternatives } from './apps.js';
import { newestDay } from './freshness.js';
import { conditions as priceConditions, planPriceWord, priceInWords, rowConverted, usdText, yearlySteps, yearTotal } from './plan-facts.js';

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
   prices, units, seats and price conditions, in any order. Other limits and
   notes do not count. */
const prints = new WeakMap();
export function tablePrint(pricing) {
  if (!pricing) return null;
  if (!prints.has(pricing)) {
    const price = (v) => [v?.monthly ?? null, v?.annualPerMonth ?? null];
    const rows = (pricing.tiers ?? []).map((t) => JSON.stringify([t.name, ...price(t), t.once ?? null, ...price(t.vendorPrice), t.per ?? null, t.unit ?? null, t.minSeats ?? null, t.promo ?? null, priceInWords(t), t.yearlyTotal ?? null, t.seats ?? null, t.seatSteps ?? null])).sort();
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
    description: pair.description,
  };
}

/* ---------- which should I pick ---------- */

/* The conditions for one side, the one that concerns most buyers first. Each
   rests on questions confirmed for both apps (validate-compare.js). */
export const conditions = (pair, side) => (side === 'a' ? pair.chooseA : pair.chooseB).map((c) => c.condition);

/* The answer as the page prints it, in one piece, for the FAQPage data: what
   each app is for, what a team pays, the example, which product the prices are
   for, the reasons. */
export function pickAnswer(pair) {
  const names = pairNames(pair);
  const reasons = ['a', 'b'].map((s) => `Pick ${names[s]} if: ${conditions(pair, s).join('; ')}.`);
  return [pair.about, ...teamLines(pair), seatStepLine(pair), pair.example?.text, pair.priceScope?.value, ...reasons].filter(Boolean).join(' ');
}

/* ---------- sources, moving, rebuilding ---------- */

// The page an answer was read on, and the other ones where it took two or three.
export const sourceLinks = (x) => [x?.url, x?.alsoAt].flat().filter(Boolean);

const endSentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/* Both directions as the page prints them; `known` is false when neither is
   confirmed, and the page then has no such section. */
export function movingLines(pair) {
  const { a, b } = pairNames(pair);
  const line = (from, to, x) => ({ label: `${from} to ${to}:`, text: x ? endSentence(x.value) : 'We could not confirm this.', answer: x });
  const lines = [line(a, b, pair.moving.aToB), line(b, a, pair.moving.bToA)];
  return { lines, known: Boolean(pair.moving.aToB || pair.moving.bToA) };
}

/* The links under the one sentence on rebuilding (`rebuild` in the pair file). */
export function rebuildLinks(pair) {
  const names = pairNames(pair);
  return ['a', 'b'].map((side) => ({
    href: `/${pair[side]}`,
    text: getApp(pair[side]).verdict === 'no' ? `Why ${names[side]} is hard to replace` : `${names[side]}: the prompt, and what you lose`,
  }));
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
  if (t.once > 0) return field === 'monthly' ? `${usdText(t.once, rowConverted(app, t))} once` : 'one payment';
  if (t.kind === 'usage') return 'billed by use';
  if (t[field] === 0 || (t.monthly === 0 && t[field] == null)) return 'free';
  if (t.monthly == null && t.annualPerMonth == null) return planPriceWord(t);
  if (t[field] == null) return field === 'monthly' ? 'yearly only' : (yearlySteps(t) ?? 'no yearly price');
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

// Without a yearly price on any plan the table has no yearly column.
export const hasYearly = (app) => app.pricing.tiers.some((t) => t.annualPerMonth > 0 || t.yearlyTotal);

// What has to stand with a plan's price: "at least 3 seats", "first-year price".
export const planConditions = (app, t) => priceConditions(app, t).filter(Boolean).join(', ');

/* ---------- what a team pays ---------- */

export const TEAM_SIZE = 5;
const cents = (n) => Math.round(n * 100) / 100;

/* What `people` people pay for a plan: `monthly`, `yearly` (per month, billed
   yearly) or `year` (one price for the year). A price per user counts the
   minimum of seats, and the next step where seats are sold in steps; a price for the account needs `seats` on its row, the
   people it includes. Null when the table cannot tell. */
export function teamCost(app, plan, people = TEAM_SIZE) {
  const t = app.pricing?.tiers?.find((x) => x.name === plan);
  if (!t) return null;
  if (t.kind === 'usage') return { byUse: true };
  const own = ownCurrency(app);
  const price = (field) => (own ? t.vendorPrice?.[field] : t[field]) ?? null;
  if (price('monthly') == null) return null;
  const sign = own?.sign ?? '$';
  if (t.per === 'user') {
    const n = t.seatSteps ? t.seatSteps.find((s) => s >= people) : Math.max(people, t.minSeats ?? 1);
    if (n === undefined) return null;
    if (t.yearlyTotal) return { sign, monthly: cents(price('monthly') * n), yearly: null, year: n <= t.yearlyTotal.upTo ? t.yearlyTotal.price : null, upTo: t.yearlyTotal.upTo };
    // $4.17 a month is $49.99 a year: five people pay five times that.
    const perMonth = price('annualPerMonth');
    const year = perMonth == null ? null : own ? perMonth * 12 : (yearTotal(app, t, perMonth) ?? perMonth * 12);
    return { sign, monthly: cents(price('monthly') * n), yearly: year == null ? null : cents((year * n) / 12), year: null };
  }
  const { included, extra, max } = t.seats ?? {};
  const more = included === 'unlimited' ? 0 : people - included;
  if (included === undefined || (more > 0 && !extra) || people > (max ?? Infinity)) return null;
  const add = more > 0 ? more * extra : 0;
  return { sign, monthly: cents(price('monthly') + add), yearly: price('annualPerMonth') == null ? null : cents(price('annualPerMonth') + add), year: null };
}

export const teamMoney = (cost, n) => `${cost.sign}${formatUsd(n, { grouped: true })}`;

/* A sum in the vendor's own currency with what it is in dollars, at the rate of
   the plan table: "€24 (about $26)". */
const inDollars = (app, n) => {
  const t = app.pricing.tiers.find((x) => x.monthly > 0 && x.vendorPrice?.monthly > 0);
  return t ? ` (${usdText((n * t.monthly) / t.vendorPrice.monthly, true)})` : '';
};

/* The lines under the opening: "For five people, Asana Starter costs $67.45 a
   month, or $54.95 a month billed yearly. ClickUp Core costs $60, or $45 billed
   yearly." One per entry of `team`, always worked out from today's plan tables.
   Two entries that differ in one app's plan only are one line. */
export function teamLines(pair) {
  const names = pairNames(pair);
  const team = pair.team ?? [];
  const label = (side, plan) => `${names[side]} ${plan.replace(/ \([^()]*\)$/, '')}`;
  const sideOf = (entry, side) => {
    const app = getApp(pair[side]);
    const cost = teamCost(app, entry[side]);
    const money = (n) => `${teamMoney(cost, n)}${entry.dollars && ownCurrency(app) ? inDollars(app, n) : ''}`;
    return { side, plan: label(side, entry[side]), cost, money, aside: entry.aside?.[side], plus: entry.plus?.[side] };
  };

  const [first, second] = team;
  const shared = team.length === 2 && !first.use && second.use?.startsWith('who need ') ? ['a', 'b'].filter((s) => first[s] === second[s]) : [];
  if (shared.length === 1) {
    const same = sideOf(first, shared[0]);
    const other = shared[0] === 'a' ? 'b' : 'a';
    const [low, high] = [sideOf(first, other), sideOf(second, other)];
    if ([same, low, high].every((s) => s.cost?.yearly != null)) {
      const it = second.use.slice('who need '.length);
      return [
        `For five people, ${low.plan} costs ${low.money(low.cost.monthly)} a month, or ${low.money(low.cost.yearly)} a month billed yearly. ${same.plan} costs ${same.money(same.cost.monthly)}, or ${same.money(same.cost.yearly)}. ` +
          `If they need ${it}, ${same.plan} has it; ${names[other]} needs ${high.plan.slice(names[other].length + 1)}, at ${high.money(high.cost.monthly)}, or ${high.money(high.cost.yearly)} billed yearly.`,
      ];
    }
  }

  return team.map((entry) => {
    const sides = ['a', 'b'].map((s) => sideOf(entry, s));
    if (sides.some((s) => !s.cost)) return null;
    const priced = sides.filter((s) => !s.cost.byUse);
    const bothMonthly = priced.length === 2 && priced.every((s) => s.cost.yearly == null && s.cost.year == null);
    const said = sides.map(({ plan, cost, money, aside, plus }) => {
      if (cost.byUse) return `${plan} has no monthly fee; you pay for use.`;
      const month = cost === priced[0].cost ? ' a month' : '';
      const is = `${plan}${aside ? `, ${aside},` : ''} costs ${money(cost.monthly)}`;
      if (plus) return `${is}${month}, plus ${plus}.`;
      // A price for the whole year that five people do not reach by the month.
      if (cost.year > cost.monthly * 12) return `${is} a month. Its yearly price is ${money(cost.year)} for 1 to ${cost.upTo} users, so five people pay less by the month.`;
      const yearly = cost.year != null ? `, or ${money(cost.year)} a year for 1 to ${cost.upTo} users` : cost.yearly != null ? `, or ${money(cost.yearly)}${month} billed yearly` : '';
      return `${is}${month}${yearly}${!yearly && !bothMonthly ? ', billed monthly only' : ''}.`;
    });
    // Neither price depends on the number of people: no "for five people".
    const start = priced.length < 2 ? '' : `For five people${entry.use ? ` ${entry.use}` : ''}, `;
    return `${start}${said.join(' ')}${bothMonthly ? ' Both bill monthly only.' : ''}${entry.note ? ` ${entry.note}` : ''}`;
  });
}

/* Where one of the two sells seats in steps, the line for one person more:
   "Asana sells seats in steps, so a team of six pays for 10: ...". */
export function seatStepLine(pair) {
  const names = pairNames(pair);
  const [plans] = pair.team ?? [];
  const n = TEAM_SIZE + 1;
  const sides = ['a', 'b'].map((s) => {
    const app = getApp(pair[s]);
    const plan = plans?.[s];
    return { name: names[s], plan, seats: app.pricing.tiers.find((t) => t.name === plan)?.seatSteps?.find((x) => x >= n), cost: teamCost(app, plan, n) };
  });
  const stepped = sides.find((s) => s.seats > n);
  const other = sides.find((s) => s !== stepped);
  if (!stepped || !sides.every((s) => s.cost?.monthly != null)) return null;
  // A yearly price above twelve monthly ones is no offer for a team of six.
  const yearly = ({ cost }) => (cost.year > cost.monthly * 12 ? '' : cost.year != null ? `, or ${teamMoney(cost, cost.year)} a year for 1 to ${cost.upTo} users` : cost.yearly != null ? `, or ${teamMoney(cost, cost.yearly)} billed yearly` : '');
  return `${stepped.name} sells seats in steps, so a team of six pays for ${stepped.seats}: ${teamMoney(stepped.cost, stepped.cost.monthly)} a month on ${stepped.plan}${yearly(stepped)}. For six, ${other.name} ${other.plan} costs ${teamMoney(other.cost, other.cost.monthly)}${yearly(other) || ' a month'}.`;
}

/* ---------- free picks ---------- */

const PICKS_MAX = 6;
export const picksFrom = (pair) => pair.picksFrom ?? ['a', 'b'];

/* Free picks for either app: the ones on both lists first, then each app's
   own first picks in turn. `standsIn` says on whose list it is. `picksFrom`
   in the pair file names the sides whose list fits here; without it, both do. The free
   edition of one of the two is left out: it replaces neither. */
export function freePicks(pair) {
  const names = pairNames(pair);
  const own = (p) => [names.a, names.b].some((n) => `${p.name} `.startsWith(`${n} `));
  const [la, lb] = ['a', 'b'].map((s) => (picksFrom(pair).includes(s) ? sortedAlternatives(getApp(pair[s])).filter((p) => !own(p)) : []));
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
    pair.priceScope,
  ].filter(Boolean).map((x) => x.checkedOn);

export const answersLastChecked = (pair, now) => newestDay(answerDays(pair), now);

/* The newest real check of anything on the page, for the sitemap. */
export function pairLastChecked(pair, now) {
  return newestDay([...answerDays(pair), ...[pair.a, pair.b].flatMap((s) => [getApp(s).pricing?.tiersCheckedOn, getApp(s).pricing?.tiersPricesUpdatedOn])], now);
}
