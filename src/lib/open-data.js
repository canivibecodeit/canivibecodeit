/* The open dataset: /data and the six files under /data/ (apps, plans, picks,
   each as CSV and JSON). Everything is read from data/apps/*.json when the
   server first needs it; no file is stored and no number is typed by hand.

   What leaves the building is an allow-list: a file holds the columns named
   below and nothing else. Editors' notes (notes, pricing.notes,
   tiers[].notes), our confidence marks, and anything about sponsors, votes or
   visitors are never a column. test/open-data.test.mjs fails when a column is
   added without being added there too, and when the text of a note turns up in
   a file. */
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { allApps, isClosedToNew, isGone, isOpenSource, isRepurposed, pickLicense, productSlug } from './apps.js';
import { appLastChecked, newestDay } from './freshness.js';
import { conditions, daysOfPass, freePlan, freePlanOnPage, licences, listNames, mainPriceDay, noteOnPage, priceText, reportedBy, rowKind, soldOnce, withPaidPlan, yearlySteps } from './plan-facts.js';
/* The vendor's own amounts where an entry records them only in an editor's
   note: [monthly, a month when a year is paid], next to the dollar prices they
   belong to. Only amounts the note states go in, or that follow from what it
   states ("1 month free"); never one worked back from our dollar price. An
   entry counts only while the plan still has those dollar prices, so a
   re-checked price never carries an old amount. */
import VENDOR_PRICES from '../data/vendor-prices.json' with { type: 'json' };

export const DATA_URL = 'https://canivibecodeit.com/data';
export const LICENSE_URL = 'https://github.com/canivibecodeit/canivibecodeit/blob/main/LICENSE';

/* ---------- free plan: yes, no or unknown ---------- */

// "no free version; ...", "no free removal tier; ..." (lib/plan-facts.js
// reads the plain forms; these name the thing that is not free).
const SAYS_NO_FREE = /^(?:there is )?no (?:[\w.-]+ ){0,3}free (?:[\w.-]+ ){0,3}(?:tier|plan|version|benchmark)\b/i;
const SAYS_FREE = /^there is an? free (?:tier|plan)\b/i;
// Something else is free after all ("...; the core app is free").
const BUT_FREE = /\bfree (?:tier|plan|version)\b|\b(?:is|are) free\b/i;
// A $0 row that is no plan you can stay on: a trial, credits given once at
// sign-up, software you host yourself, access only for some customers.
const NOT_A_PLAN = [
  /\btrial\b|\bsign-?up\b|\bself-hosted\b|\bqualifying\b|\bwind-down\b|\bprototype\b|\bbuild ?\/ ?test\b/i,
  /\bnot an? (?:permanent|general|production|indefinite)\b|\bsignup allowance\b|\bonly while\b|\bnot the paid\b|\bnot a free\b|^valid for \d+ days/i,
];
const isStayFree = (t) => t.monthly === 0 && !NOT_A_PLAN[0].test(t.name ?? '') && ![t.limits, t.notes].some((s) => NOT_A_PLAN[1].test(s ?? ''));

/* What the app's page answers, where it answers yes or no. For the others the
   entry decides. 'yes': the vendor lists a plan at $0 a month, trials left out
   (it may be small, or give its credits once: the limits say so). 'no': the
   data says there is none. 'unknown': an entry that says neither clearly, or a
   product that is no longer sold to new customers. */
export function hasFreePlan(app) {
  if (isGone(app) || isRepurposed(app) || isClosedToNew(app)) return 'unknown';
  const onPage = app.name ? freePlanOnPage(app) : null;
  if (onPage) return onPage;
  const p = app.pricing ?? {};
  const said = (p.freeTierCaps ?? p.freeTier ?? '').trim();
  if (freePlan(app) === 'no') return 'no';
  if (SAYS_NO_FREE.test(said)) return BUT_FREE.test(said.replace(SAYS_NO_FREE, '')) ? 'unknown' : 'no';
  if ((p.tiers ?? []).some((t) => isStayFree(t) && !isClosedPlan(t))) return 'yes';
  if (!(p.tiers ?? []).some((t) => t.monthly === 0) && SAYS_FREE.test(said)) return 'yes';
  // Entries without a plan table have one sentence about the free plan.
  if (!p.tiers && /\bfree (?:[\w-]+ )?plan\b|\bfree tier\b/i.test(p.freeTier ?? '')) return 'yes';
  return 'unknown';
}

/* ---------- prices: billing, currency, still valid or last seen ---------- */

const SYMBOLS = { EUR: '€', GBP: '£', SGD: 'S\\$' };
// "79.90 lei a month", "99 lei per pupil a month": the name follows the amount.
const WORDS = { RON: 'lei(?: per [a-z]+)?' };
const CURRENCY = '(?:[€£₹]|\\b(?:EUR|GBP|INR|RON|SGD|ECB|euros?|pounds?)\\b)';
// A note that says our dollar price is a conversion. Read here, never printed.
const SAYS_CONVERTED = new RegExp(`\\bconvert[^.]*${CURRENCY}|${CURRENCY}[^.]*\\bconver|published in (?:EUR|GBP)|source currency is|approximate USD equivalent`, 'i');

// "79,90", "2,990", "12.50"
const amount = (text) => Number(/,\d{2}$/.test(text) ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, ''));
const cents = (n) => Math.round(n * 100) / 100;
const usd = (n) => (typeof n === 'number' ? cents(n) : null);
const positive = (n) => typeof n === 'number' && n > 0;

const appCurrency = (p) => p.convertedFrom ?? (p.currency && p.currency !== 'USD' ? p.currency : null);

/* "€24 a month, or €20 billed yearly", "£33 a month, or £330 a year", "€29 a
   month, billed yearly", "€20 a month billed yearly". The amount before "billed
   yearly" is a month's or the whole year's ("€81 billed yearly"); `perMonth`,
   our dollar price, tells which: a month in lei is about 5 times that number, a
   year in pounds about 9 times. */
function printedAmounts(limits, currency, perMonth) {
  const sign = SYMBOLS[currency];
  const word = WORDS[currency];
  const price = sign ? `${sign}([\\d.,]*\\d)` : word ? `(\\d[\\d.,]*) ${word}` : null;
  const find = (tail) => {
    const m = price && new RegExp(`${price}${tail}\\b`).exec(limits ?? '');
    return m ? amount(m[1]) : null;
  };
  const billed = find(' a month,? billed yearly') ?? find(' billed yearly');
  const year = billed == null ? find(' a year') : billed > perMonth * 7 ? billed : null;
  return [find(' a month(?!,? billed yearly)'), year ? cents(year / 12) : billed];
}

const billedByUse = (tier) => rowKind(tier) === 'usage' && !tier.monthly && !tier.annualPerMonth && !tier.once;

/* What a plan's price depends on, in the site's own words: "at least 3 seats",
   "promotional price", "$950 a year for 1 to 10 users". */
function priceTerms(app, tier) {
  const said = [
    ...conditions(app, tier),
    tier.rate,
    yearlySteps(tier),
    tier.yearlyPromo ? 'the yearly price is an offer' : null,
    billedByUse(tier) && (tier.monthly === 0 || (tier.kind && !tier.rate)) ? 'billed by use' : null,
    withPaidPlan(tier) ? 'included with a paid plan' : null,
  ].filter(Boolean);
  return said.length ? said.join('; ') : null;
}

/* The prices of one plan. `currency` is set when the dollar prices are a
   conversion; a converted price whose original amount is not on record is left
   out, because nobody could check it. */
export function planPrices(app, tier) {
  const p = app.pricing;
  const table = VENDOR_PRICES[app.slug];
  const known = table?.plans[tier.name];
  const noted = known && known.usd[0] === (tier.monthly ?? null) && known.usd[1] === (tier.annualPerMonth ?? null) ? known : null;
  const currency = tier.convertedFrom ?? (noted ? table.currency : appCurrency(p) ?? (SAYS_CONVERTED.test(tier.notes ?? '') ? 'unknown' : null));
  const priced = positive(tier.monthly) || positive(tier.annualPerMonth);
  // No base fee, billed by use: "$0" would read as free.
  if (billedByUse(tier)) return { month: null, yearly: null, currency: null, own: [null, null] };
  if (!currency || !priced) return { month: usd(tier.monthly), yearly: usd(tier.annualPerMonth), currency: null, own: [null, null] };
  const printed = printedAmounts(tier.limits, currency, tier.annualPerMonth);
  const own = [tier.monthly, tier.annualPerMonth].map((n, i) =>
    positive(n) ? tier.vendorPrice?.[i ? 'annualPerMonth' : 'monthly'] ?? noted?.own[i] ?? printed[i] : null
  );
  // One price for any length of time ("€5 a month"): the year has the same.
  if (own[1] == null && tier.annualPerMonth === tier.monthly) own[1] = own[0];
  const keep = (n, i) => (positive(n) && own[i] == null ? null : usd(n));
  const month = keep(tier.monthly, 0);
  const yearly = keep(tier.annualPerMonth, 1);
  return { month, yearly, currency: own.some((x) => x != null) ? currency : null, own };
}

/* What the plan costs once, under the same rule: "€69 once, about $73.76". */
function oncePrice(app, tier) {
  const price = usd(tier.once);
  const currency = tier.convertedFrom ?? app.pricing?.convertedFrom;
  if (price == null || !currency) return { price, currency: null, own: null };
  const m = SYMBOLS[currency] && new RegExp(`${SYMBOLS[currency]}([\\d.,]*\\d) once\\b`).exec(tier.limits ?? '');
  return m ? { price, currency, own: amount(m[1]) } : { price: null, currency: null, own: null };
}

/* The same for the main price, with how it is billed. The plan row that
   carries the price decides both; only without one do the entry's own words
   (pricing.basis, which can hold an editor's remark and is never printed). */
export function mainPrice(app) {
  const p = app.pricing ?? {};
  const none = { price: null, once: null, plan: null, billing: null, currency: null, own: null, terms: null };
  const price = usd(app.priceMonthly);
  // A single payment ("30-day pass") is no monthly price. The plan the entry
  // names, else the cheapest license.
  if (p.unit === 'one-time' || (price == null && soldOnce(app))) {
    const list = licences(app);
    const row = list.find((t) => t.name === p.plan) ?? (p.once ? null : list[0]);
    const { price: once, currency, own } = row ? oncePrice(app, row) : { price: usd(p.once ?? app.priceMonthly), currency: null, own: null };
    const days = daysOfPass(app);
    const terms = [row && priceTerms(app, row), days && `for ${days} days`].filter(Boolean).join('; ') || null;
    return once == null ? none : { ...none, once, plan: row?.name ?? p.plan ?? null, billing: 'once', currency, own, terms };
  }
  if (price == null) return none;

  // The plan the price is named after first, then any plan with that price.
  // The main price is never an add-on's; a row for some buyers comes last.
  const rows = (p.tiers ?? []).filter((t) => positive(price) && rowKind(t) !== 'add-on').sort((a, b) => (rowKind(a) === 'restricted') - (rowKind(b) === 'restricted'));
  const has = (t, key) => usd(t[key]) === price;
  const tier = rows.find((t) => t.name === p.plan && (has(t, 'monthly') || has(t, 'annualPerMonth')))
    ?? rows.find((t) => has(t, 'monthly')) ?? rows.find((t) => has(t, 'annualPerMonth'));
  const yearly = tier != null && usd(tier.monthly) !== price;
  const billing = tier ? (yearly ? 'yearly' : 'monthly') : billingInWords(p.basis ?? '');

  const plan = tier?.name ?? p.plan ?? null;

  const terms = tier ? priceTerms(app, tier) : null;

  const row = tier && planPrices(app, tier);
  const native = /(\d[\d.,]*)\s*(EUR|GBP|RON|IDR|SGD)\b( (?:a|per) year\b)?/.exec(p.native ?? '');
  if (native && row?.own[yearly ? 1 : 0] == null) return { ...none, price, plan, billing, currency: native[2], own: cents(amount(native[1]) / (native[3] ? 12 : 1)), terms };
  if (tier) {
    const kept = yearly ? row.yearly : row.month;
    return kept == null ? none : { ...none, price, plan, billing, currency: row.currency, own: row.own[yearly ? 1 : 0], terms };
  }
  return appCurrency(p) || SAYS_CONVERTED.test(p.notes ?? '') ? none : { ...none, price, plan, billing };
}

function billingInWords(basis) {
  if (/^monthly;/i.test(basis)) return 'monthly';
  if (/one-time/i.test(basis)) return 'once';
  if (/annual|year/i.test(basis)) return 'yearly';
  return /month/i.test(basis) ? 'monthly' : null;
}

/* 'last seen': the product is gone, or the name now belongs to another one.
   'existing customers only': no longer sold to new ones. 'not confirmed': the
   site says that it has no confirmed price today. */
const priceStatus = (app) => (isGone(app) || isRepurposed(app) ? 'last seen' : isClosedToNew(app) ? 'existing customers only' : 'for new customers');
// A plan of a product that is on sale, but that a new customer cannot take.
const CLOSED_PLAN = /\b(?:not (?:available|sold|generally available) to new\b|existing customers only\b|available only to accounts created before\b|only offered as an upgrade for existing\b|available as an upgrade in eligible accounts\b)/i;
const isClosedPlan = (tier) => [tier.limits, tier.notes].some((s) => CLOSED_PLAN.test(s ?? ''));
function productStatus(app) {
  if (isGone(app)) return 'closed';
  if (isRepurposed(app)) return 'replaced by another product';
  if (isClosedToNew(app)) return 'closed to new customers';
  return typeof app.closesOn === 'string' ? `closes on ${app.closesOn}` : 'on sale';
}

/* ---------- the three files ---------- */

// The app's own free plan is no pick for it, here as on the site.
const freePicks = (app) => (app.alternatives ?? []).filter((a) => !a.ownFreePlan);
const pageUrl = (app) => `https://canivibecodeit.com/${app.slug}`;
function appRow(app) {
  const p = app.pricing ?? {};
  // Where the day is the plan table's, the page is the table's as well.
  const day = mainPriceDay(app);
  const fromTable = day !== p.checkedOn && (day === p.tiersCheckedOn || day === p.tiersPricesUpdatedOn);
  const { price, once, plan, billing, currency, own, terms } = mainPrice(app);
  const free = hasFreePlan(app);
  const picks = freePicks(app);
  return {
    slug: app.slug,
    name: app.name,
    page: pageUrl(app),
    website: app.domain,
    category: app.category,
    verdict: app.verdict,
    verdict_reason: app.verdictSummary,
    product_status: productStatus(app),
    price_usd_month: price,
    price_usd_once: once,
    price_plan: plan,
    price_unit: p.unit ?? null,
    price_billing: billing,
    price_terms: terms,
    price_note: noteOnPage(app),
    price_from_article: reportedBy(app) != null,
    price_status: price != null || once != null ? priceStatus(app) : priceText(app) === 'not confirmed' ? 'not confirmed' : null,
    original_currency: currency,
    original_price_month: once == null ? own : null,
    original_price_once: once == null ? null : own,
    price_checked_on: day,
    price_source: (fromTable ? p.tiersSources?.[0] : null) ?? p.source ?? p.tiersSources?.[0] ?? null,
    free_plan: free,
    free_plan_limits: free === 'yes' ? p.freeTierCaps ?? null : null,
    free_picks: picks.length,
    open_source_picks: picks.filter(isOpenSource).length,
  };
}

function planRow(app, tier) {
  const p = app.pricing;
  const { month, yearly, currency, own } = planPrices(app, tier);
  const once = oncePrice(app, tier);
  return {
    app: app.slug,
    app_name: app.name,
    plan: tier.name,
    kind: rowKind(tier),
    price_usd_month: month,
    price_usd_month_billed_yearly: yearly,
    price_usd_once: once.price,
    priced_per: 'unit' in tier ? tier.unit ?? 'flat' : tier.per ?? null,
    price_terms: priceTerms(app, tier),
    price_note: reportedBy(app),
    price_from_article: reportedBy(app) != null,
    limits: tier.limits ?? null,
    price_status: priceStatus(app) === 'for new customers' && isClosedPlan(tier) ? 'existing customers only' : priceStatus(app),
    original_currency: currency ?? once.currency,
    original_price_month: own[0],
    original_price_month_billed_yearly: own[1],
    original_price_once: once.own,
    checked_on: p.tiersCheckedOn ?? null,
    price_updated_on: tier.updatedPrices ? p.tiersPricesUpdatedOn : null,
    source: p.tiersSources?.[0] ?? p.source ?? null,
  };
}

function pickRow(app, pick) {
  const f = pick.facts ?? {};
  return {
    app: app.slug,
    app_name: app.name,
    pick: pick.name,
    pick_url: pick.url,
    type: pick.type,
    license: pickLicense(pick),
    repository: pick.repo ?? null,
    platforms: pick.platforms ?? [],
    hosting: pick.selfHost ?? null,
    runs: f.runs ?? null,
    what_it_lacks: f.gapVsPaid ?? null,
    closes_on: pick.closesOn ?? null,
    checked_on: newestDay([pick.checkedOn, f.checkedOn]),
  };
}

// Every column, in file order, with what it means. The page prints this list.
export const FILES = {
  apps: {
    title: 'Apps',
    what: 'one row per paid app: verdict, reason, main price, free plan',
    rows: (apps) => apps.map(appRow),
    columns: {
      slug: 'the app’s short name on this site; joins the three files',
      name: 'the app',
      page: 'its page on this site',
      website: 'the vendor’s domain',
      category: 'one category per app',
      verdict: 'yes, kinda or no: can an AI coding agent rebuild a version for one person',
      verdict_reason: 'our reason, in a few sentences',
      product_status: 'on sale, closed to new customers, closing, closed, or replaced by another product',
      price_usd_month: 'the usual paid plan, US dollars a month; empty when there is no single monthly price',
      price_usd_once: 'US dollars, for a product that is paid once',
      price_plan: 'the plan that price belongs to',
      price_unit: 'flat, per-seat, usage, one-time or custom',
      price_billing: 'monthly, yearly (shown per month) or once; empty when not recorded',
      price_terms: 'what that price depends on, such as a minimum of seats or an offer; empty when we have recorded nothing',
      price_note: 'the note on the price on this site; it names the article when the price comes from one',
      price_from_article: 'true when the price comes from an article by somebody else, because the vendor’s site does not let our tool read it',
      price_status: 'for new customers, existing customers only, last seen (the product is gone), or not confirmed (we have no price we can stand behind); empty when we give no main price; the plans file may have prices',
      original_currency: 'filled when the price list is in another currency and the dollar price is a conversion, by us or by the vendor',
      original_price_month: 'the vendor’s own amount in that currency',
      original_price_once: 'the same for a product that is paid once',
      price_checked_on: 'the day we last checked the price; for a price from an article, the date of the article',
      price_source: 'the page the price comes from: the vendor’s own, its page in an app store, or the article',
      free_plan: 'yes, no or unknown',
      free_plan_limits: 'what the free plan allows',
      free_picks: 'free tools we list for this app; its own free plan is left out',
      open_source_picks: 'how many of them are open source',
    },
  },
  plans: {
    title: 'Plans',
    what: 'one row per plan: monthly and yearly price, limits',
    // No plans of a product that is gone or was replaced, as on its page.
    rows: (apps) => apps.filter((app) => !isGone(app) && !isRepurposed(app)).flatMap((app) => (app.pricing?.tiers ?? []).map((t) => planRow(app, t))),
    columns: {
      app: 'slug of the app',
      app_name: 'the app',
      plan: 'the name of the plan',
      kind: 'plan, add-on, usage (billed by use), term (several months paid at once), volume (a price for larger numbers), or restricted (for some buyers only, or for one part of the product)',
      price_usd_month: 'US dollars a month when not paid by the year; a plan paid every 3 or 6 months is shown per month; empty when not offered or not published',
      price_usd_month_billed_yearly: 'US dollars a month when a year is paid',
      price_usd_once: 'US dollars, paid once',
      priced_per: 'user, workspace, flat, or the unit the vendor names, such as location',
      price_terms: 'what the price depends on, such as a minimum of seats or an offer; empty when we have recorded nothing',
      price_note: 'names the article when the prices of the app come from one',
      price_from_article: 'true when the prices come from an article by somebody else',
      limits: 'the limits of the plan, in our words',
      price_status: 'for new customers or existing customers only',
      original_currency: 'filled when the dollar prices are conversions, by us or by the vendor',
      original_price_month: 'the vendor’s own monthly amount',
      original_price_month_billed_yearly: 'the vendor’s own amount a month when a year is paid',
      original_price_once: 'the vendor’s own amount, paid once',
      checked_on: 'the day we last read the plans; for plans from an article, the date of the article',
      price_updated_on: 'the day we last updated a price of this plan, when that is later than checked_on; of its two prices, one may still be from checked_on',
      source: 'the page the plans come from: the vendor’s own, its page in an app store, or the article',
    },
  },
  picks: {
    title: 'Free picks',
    what: 'one row per paid app and free tool: license, how it runs, what it lacks',
    rows: (apps) => apps.flatMap((app) => freePicks(app).map((a) => pickRow(app, a))),
    columns: {
      app: 'slug of the paid app',
      app_name: 'the paid app',
      pick: 'the free tool',
      pick_url: 'its website',
      type: 'open-source, or free: a free plan, closed code, or a license that limits use',
      license: 'as we have it on file for the tool; proprietary-free is closed code; empty when not recorded',
      repository: 'where the code is',
      platforms: 'where it runs',
      hosting: 'hosted, one-click, docker or ops: the work of running it',
      runs: 'local, cloud, both or self-hosted; empty when not recorded',
      what_it_lacks: 'the biggest gap against the paid app; empty when not recorded',
      closes_on: 'the last day of the tool, when its maker has named one',
      checked_on: 'the day the entry was last checked',
    },
  },
};

// Sorted by slug: the shared list can be reordered by a page that rendered before.
const sortedApps = () => [...allApps()].sort((a, b) => (a.slug < b.slug ? -1 : 1));

/* What was worked out, for as long as the entries are the same. The site reads
   them again when a pick has closed (nextClosing in lib/apps.js); rows, numbers
   and files then follow together. */
let source;
let kept = {};
function keep(key, make) {
  const now = allApps();
  if (now !== source) [source, kept] = [now, {}];
  return (kept[key] ??= make());
}

export const dataset = () =>
  keep('rows', () => {
    const apps = sortedApps();
    return Object.fromEntries(Object.entries(FILES).map(([key, f]) => [key, f.rows(apps)]));
  });

/* ---------- the numbers on the page ---------- */

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length === 0 ? null : s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const share = (n, of) => Math.round((n / of) * 100);
// How many rows were last checked in each month, newest first.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const perMonth = (days) => {
  const counts = {};
  for (const d of days) if (d) counts[d.slice(0, 7)] = (counts[d.slice(0, 7)] ?? 0) + 1;
  return counts;
};

/* The free tools behind the picks. The site's product key (productSlug) splits
   a tool that is listed under two names ("Baserow", "Baserow Free"). Here two names are one tool when they have the same repository, or
   differ only in case, punctuation or the word "free". The pairs those rules
   cannot see are in SAME_TOOL. An app counts once per tool. */
const SAME_TOOL = {
  'lumi-h5p-desktop-editor': 'lumi',
};
// OnyX, a Mac utility, and Onyx, an AI assistant.
const TWO_TOOLS = /^onyx$/i;
const plainName = (name) => name.toLowerCase().replace(/\bfree\b/g, '').replace(/[^a-z0-9]+/g, '');
const address = (url) => url?.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/+$/, '');
export function freeTools(picks) {
  const tools = new Map();
  const at = new Map();
  for (const r of picks) {
    const slug = productSlug(r.pick, r.pick_url);
    const keys = [`slug ${SAME_TOOL[slug] ?? slug}`, ...(TWO_TOOLS.test(r.pick) ? [] : [`name ${plainName(r.pick)}`]), ...(r.repository ? [`at ${address(r.repository)}`] : [])];
    const found = [...new Set(keys.map((k) => at.get(k)).filter(Boolean))];
    const tool = found[0] ?? { names: new Map(), apps: new Set(), open: false };
    for (const other of found.slice(1)) {
      for (const [name, count] of other.names) tool.names.set(name, (tool.names.get(name) ?? 0) + count);
      for (const app of other.apps) tool.apps.add(app);
      tool.open ||= other.open;
      tools.delete(other);
      for (const [k, v] of at) if (v === other) at.set(k, tool);
    }
    tool.names.set(r.pick, (tool.names.get(r.pick) ?? 0) + 1);
    tool.apps.add(r.app);
    tool.open ||= r.type === 'open-source';
    tools.set(tool, true);
    for (const k of keys) at.set(k, tool);
  }
  return [...tools.keys()]
    .map((t) => ({ name: [...t.names].sort((a, b) => b[1] - a[1])[0][0], names: [...t.names.keys()], apps: t.apps.size, open: t.open }))
    .sort((a, b) => b.apps - a.apps || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
}

/* Everything the page states, counted from the rows of the files, so that a
   reader who downloads them gets the same numbers. */
export const numbers = () => keep('numbers', countAll);
const hasPrice = (r) => r.price_usd_month != null || r.price_usd_once != null;
function countAll() {
  const { apps, plans, picks } = dataset();
  const count = (key, value) => apps.filter((r) => r[key] === value).length;
  const verdicts = { yes: count('verdict', 'yes'), kinda: count('verdict', 'kinda'), no: count('verdict', 'no') };
  const free = { yes: count('free_plan', 'yes'), no: count('free_plan', 'no'), unknown: count('free_plan', 'unknown') };
  const both = plans.filter((r) => r.kind === 'plan' && r.price_usd_month > 0 && r.price_usd_month_billed_yearly > 0);
  const tools = freeTools(picks);
  const months = { prices: perMonth(apps.filter(hasPrice).map((r) => r.price_checked_on)), plans: perMonth(plans.filter((r, i) => r.app !== plans[i - 1]?.app).map((r) => r.checked_on)), picks: perMonth(picks.map((r) => r.checked_on)) };
  return {
    apps: apps.length,
    plans: plans.length,
    picks: picks.length,
    verdicts,
    shares: { yes: share(verdicts.yes, apps.length), kinda: share(verdicts.kinda, apps.length), no: share(verdicts.no, apps.length) },
    withOpenSource: apps.filter((r) => r.open_source_picks > 0).length,
    withPicks: apps.filter((r) => r.free_picks > 0).length,
    free: { ...free, known: free.yes + free.no, share: share(free.yes, free.yes + free.no) },
    yearly: { plans: both.length, off: Math.round(median(both.map((r) => 1 - r.price_usd_month_billed_yearly / r.price_usd_month)) * 100) },
    tools: tools.length,
    openSourceTools: tools.filter((t) => t.open).length,
    // The five most listed tools, and any other with as many apps as the fifth.
    top: tools.filter((t) => t.apps >= (tools[4]?.apps ?? 0)),
    months: [...new Set(Object.values(months).flatMap((m) => Object.keys(m)))].sort().reverse().map((ym) => ({ ym, prices: months.prices[ym] ?? 0, plans: months.plans[ym] ?? 0, picks: months.picks[ym] ?? 0 })),
    withPlans: new Set(plans.map((r) => r.app)).size,
    fromArticle: apps.filter((r) => r.price_from_article).length,
    notConfirmed: count('price_status', 'not confirmed'),
    withPrice: apps.filter(hasPrice).length,
    lastSeen: count('price_status', 'last seen'),
    converted: new Set([...apps, ...plans].filter((r) => r.original_currency).map((r) => r.slug ?? r.app)).size,
  };
}

const n = (x) => x.toLocaleString('en-US');

// "Mautic and systeme.io stand in for the most paid apps on our list: 22 each"
function topText(top) {
  const groups = [...new Set(top.map((t) => t.apps))].map((apps) => ({ apps, names: listNames(top.filter((t) => t.apps === apps).map((t) => t.name)), many: top.filter((t) => t.apps === apps).length > 1 }));
  const [first, ...rest] = groups;
  return {
    claim: `${first.names} ${first.many ? 'stand' : 'stands'} in for the most paid apps on our list: ${first.apps}${first.many ? ' each' : ''}.`,
    rest: rest.length ? `Next: ${rest.map((g) => `${g.names} (${g.apps}${g.many ? ' each' : ''})`).join(', ')}. ` : '',
  };
}

/* The numbers as sentences that stay true when quoted alone, each with how it
   is counted. `id` is the anchor to link to; do not rename one. */
export function statements() {
  const d = numbers();
  const { claim, rest } = topText(d.top);
  return [
    {
      id: 'verdicts',
      claim: `An AI coding agent can rebuild ${n(d.verdicts.yes)} of ${n(d.apps)} paid apps (${d.shares.yes}%) for one person’s use, by our judgment. ${n(d.verdicts.kinda)} are partly possible (${d.shares.kinda}%), ${n(d.verdicts.no)} are out of reach (${d.shares.no}%).`,
      how: 'Every app has one verdict: yes, kinda or no. Products that have closed since keep theirs and are counted.',
    },
    {
      id: 'open-source',
      claim: `${n(d.withOpenSource)} of ${n(d.apps)} paid apps (${share(d.withOpenSource, d.apps)}%) have at least one open-source stand-in on our list.`,
      how: 'We count apps with a pick of the type open-source. An app without one may still have a stand-in that we have not listed.',
    },
    {
      id: 'free-plan',
      claim: `${n(d.free.yes)} of the ${n(d.free.known)} paid apps with a clear answer on file have a free plan (${d.free.share}%).`,
      how: `A free version or a plan at $0 a month counts, a trial does not. Some of these plans take a fee on sales. ${n(d.free.unknown)} more apps are left out, because our entry gives no clear answer or new customers can no longer buy the product.`,
    },
    {
      id: 'yearly-billing',
      claim: `Paying by the year makes a plan ${d.yearly.off}% cheaper per month (median).`,
      how: `Counted over the ${n(d.yearly.plans)} plans that have both a monthly and a yearly price. Only rows with the kind plan count: add-ons and student prices are left out, and so are products that are gone.`,
    },
    {
      id: 'free-tools',
      claim,
      how: `${rest}We count the paid apps that have the tool as a free pick. A tool listed under two names counts once. The list has ${n(d.tools)} different tools, ${n(d.openSourceTools)} of them open source.`,
    },
  ];
}

export const pageTitle = () => `Open data: prices and free alternatives of ${n(numbers().apps)} paid apps`;
export const pageDescription = () =>
  `Prices, plans, free alternatives and an AI rebuild verdict for ${n(numbers().apps)} paid apps, as CSV and JSON. MIT license, with the source and date of each price.`;

/* schema.org Dataset for the page. */
export function datasetLd() {
  const d = numbers();
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: pageTitle(),
    description: `${n(d.apps)} paid apps with a verdict on whether an AI coding agent can rebuild them, ${n(d.plans)} plans with monthly and yearly prices, and ${n(d.picks)} pairs of a paid app and a free tool. Prices come with their source and date.`,
    url: DATA_URL,
    license: 'https://opensource.org/license/mit',
    isAccessibleForFree: true,
    creator: { '@type': 'Organization', name: 'Can I Vibecode It?', url: 'https://canivibecodeit.com' },
    dateModified: lastChecked(),
    keywords: ['software prices', 'SaaS pricing', 'free plans', 'open-source alternatives', 'AI coding agents'],
    variableMeasured: ['verdict', 'monthly price', 'yearly price', 'free plan', 'plan limits', 'license', 'date checked'],
    distribution: FILE_NAMES.map((name) => {
      const f = dataFile(name);
      return {
        '@type': 'DataDownload',
        name: `${FILES[name.split('.')[0]].title} (${name.split('.')[1].toUpperCase()})`,
        encodingFormat: f.type.split(';')[0],
        contentUrl: `${DATA_URL}/${name}`,
        contentSize: `${f.body.length} B`,
      };
    }),
  };
}

// The newest check of anything in the files; never the clock.
export const lastChecked = () => keep('checked', () => newestDay(allApps().map((a) => appLastChecked(a))));

/* ---------- writing them ---------- */

// A text a spreadsheet would run as a formula gets a leading apostrophe.
const csvCell = (v) => {
  if (v == null) return '';
  let s = Array.isArray(v) ? v.join('; ') : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(rows, columns) {
  return `${[columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n')}\r\n`;
}
function toJson(key, rows) {
  const head = { name: `Can I Vibecode It: ${FILES[key].title.toLowerCase()}`, source: DATA_URL, license: 'MIT', license_url: LICENSE_URL, newest_check: lastChecked(), rows: rows.length };
  // One row per line: easy to read, to diff and to stream.
  return `${JSON.stringify(head).slice(0, -1)},"data":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
}

export const FILE_NAMES = Object.keys(FILES).flatMap((key) => [`${key}.csv`, `${key}.json`]);
const TYPES = { csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8' };

/* One download: built once, then served from memory, also in its compressed
   form. The data changes with a deploy, or when a pick has closed. */
export function dataFile(name) {
  if (!FILE_NAMES.includes(name)) return null;
  return keep(name, () => {
    const [key, format] = name.split('.');
    const rows = dataset()[key];
    // The mark in front tells a spreadsheet that the file is UTF-8 (€, accents).
    const body = Buffer.from(format === 'csv' ? `\uFEFF${toCsv(rows, Object.keys(FILES[key].columns))}` : toJson(key, rows));
    return {
      name,
      type: TYPES[format],
      body,
      gzip: gzipSync(body),
      etag: createHash('sha256').update(body).digest('base64url').slice(0, 20),
    };
  });
}

// "480 KB", "1.4 MB"
export const sizeText = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
