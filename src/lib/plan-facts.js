/* What an app's plan table says, for sentences on the pages. Read from the
   pricing fields only (tiers, freeTierCaps, plan, unit, priceMonthly), never
   from prose or notes. Every sentence is a fixed pattern; when the fields do
   not carry it, the function returns null and the page leaves it out. */
import { formatUsd as plainUsd, formatYearly, hasLivePrice, isClosedToNew, isGone, isRepurposed, lastPrice, ownFreePlanPick, pickText, priceLabel } from './apps.js';

// "no free tier; 14-day trial", "no permanent free tier; ...". The leading
// "no" is how the field says it; "no numeric cap" further on does not count.
const SAYS_NO_FREE = /^(?:there is )?no (?:[a-z-]+ ){0,2}free (?:tier|plan)\b/i;

/* Does the vendor sell a free plan? 'yes' (a $0 plan in the table), 'no' (the
   data says there is none) or null (not known). A $0 row next to "no free
   tier" is a trial or a pay-as-you-go plan, so the sentence wins. */
export function freePlan(app) {
  const p = app.pricing ?? {};
  if (typeof p.freeTierCaps === 'string' && SAYS_NO_FREE.test(p.freeTierCaps.trim())) return 'no';
  if (Array.isArray(p.tiers) && p.tiers.some((t) => t.monthly === 0)) return 'yes';
  return null;
}

// "A", "A and B", "A, B and C"
export const listNames = (names) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const formatUsd = (n) => plainUsd(n, { grouped: true });

/* ---------- which rows of the table are plans ---------- */

/* A row is only named as "from $X" or as the top price when it is a plan a new
   customer can take by itself, billed by the month or the year. Names say most
   of it; the rest is recorded on the row as `kind` (TIER_KINDS in
   validate-app.js): an add-on or credit pack, billing by use, a term paid up
   front, a volume band, or a row only some buyers get (students, a seat with
   part of the tool, a product sold next to it, a plan that is not on sale yet).
   `kind: "plan"` is for the opposite: a row whose name only sounds restricted.

   Four more fields say what a price depends on, so that no sentence gives a
   "from" price a reader cannot have:
   - `minSeats`: the plan starts at that many seats. It sets "from" only when
     every plan has a minimum, and the minimum is printed with it.
   - `promo`: the price is an offer ("first-year price"). Printed with it.
   - `condition`: anything else a reader has to know with the price ("you choose
     the price, usually $7 to $14"). Printed with it.
   - `yearlyPromo`: only the yearly-billing price is one. It is left out. */
const RESTRICTED_PLAN =
  /\b(?:(?<!hobby & )students?|teachers?|educators?|professors?|education|edu|educational|academic|nonprofits?|promotional|new customers|existing customers|legacy|add-?ons?|extra credits?|upgrade)\b/i;
const BY_USE = /\bpay[- ]?as[- ]?you[- ]?go\b/i;
const ADD_ON = /\badd-?ons?\b|\bextra credits?\b/i;

/* What a row is, for a table without our sentences around it (the open data):
   the recorded `kind`, else what the name says. */
export const rowKind = (t) =>
  t.kind ?? (ADD_ON.test(t.name ?? '') ? 'add-on' : BY_USE.test(t.name ?? '') ? 'usage' : RESTRICTED_PLAN.test(t.name ?? '') ? 'restricted' : 'plan');

const same = (a, b) => a != null && b != null && Math.abs(a - b) < 0.011;
const planTable = (app) => (Array.isArray(app.pricing?.tiers) ? app.pricing.tiers : []);
const isPlan = (t) => t.kind === 'plan' || (t.kind === undefined && !RESTRICTED_PLAN.test(t.name ?? ''));

/* Some tables give one plan a row per billing ("Pro Monthly", "Pro Yearly").
   They are read as one plan with two prices, under the name they share. */
const BILLING_WORDS = /[,\s]*\b(?:billed|monthly|yearly|annual|annually|subscription|one year|(?:1|12) months?)\b/gi;
const sharedName = (t) => t.name.replace(BILLING_WORDS, '').trim();
const planCache = new WeakMap();
function plansOf(app) {
  const table = planTable(app);
  if (planCache.has(table)) return planCache.get(table);
  const out = [];
  for (const t of table) {
    const twin =
      isPlan(t) && t.once === undefined && t.name !== sharedName(t)
        ? out.find((x) => isPlan(x) && x.per === t.per && x.shared === sharedName(t) && ((x.monthly > 0 && x.annualPerMonth == null && t.monthly == null && t.annualPerMonth > 0) || (x.monthly == null && x.annualPerMonth > 0 && t.monthly > 0 && t.annualPerMonth == null)))
        : null;
    if (twin) {
      const [m, y] = t.monthly > 0 ? [t, twin] : [twin, t];
      // A yearly price that is an offer next to a regular monthly one is left out.
      // The yearly row says what the vendor bills for a year (yearTotal reads it).
      Object.assign(twin, { name: twin.shared || null, yearText: [y.notes, y.limits].filter(Boolean).join(' '), monthly: m.monthly, annualPerMonth: y.promo && !m.promo ? null : y.annualPerMonth, minSeats: m.minSeats ?? y.minSeats, promo: m.promo, updatedPrices: [...(m.updatedPrices ?? []), ...(y.updatedPrices ?? [])] });
    }
    else out.push({ ...t, shared: sharedName(t), ...(t.yearlyPromo && t.monthly > 0 ? { annualPerMonth: null } : {}) });
  }
  planCache.set(table, out);
  return out;
}
const pricedPlans = (app) => plansOf(app).filter((t) => isPlan(t) && (t.monthly > 0 || t.annualPerMonth > 0));
// What a plan costs a month as it is quoted here: on monthly billing when the
// vendor sells it, else on yearly billing.
const amount = (t) => t.monthly || t.annualPerMonth;
const lowest = (list, by) => list.reduce((low, t) => (low == null || by(t) < by(low) ? t : low), null);

/* The cheapest plan, compared on one kind of billing at a time: a plan sold
   only by the year wins only when it is cheaper than every other plan on any
   billing, so "$29, or $14.50 billed yearly" never beats "$15". Plans for one
   buyer come before plans with a minimum number of seats. */
export function cheapestPlan(app) {
  const all = pricedPlans(app);
  const open = all.filter((t) => !(t.minSeats > 1));
  const plans = open.length ? open : all;
  const monthly = lowest(plans.filter((t) => t.monthly > 0), (t) => t.monthly);
  const yearly = lowest(plans.filter((t) => t.annualPerMonth > 0), (t) => t.annualPerMonth);
  if (!monthly || !yearly) return monthly ?? yearly;
  return yearly.monthly == null && yearly.annualPerMonth < monthly.monthly ? yearly : monthly;
}
const topPlan = (app) => pricedPlans(app).reduce((top, t) => (top == null || amount(t) > amount(top) ? t : top), null);

/* ---------- the cell of a plan that has no monthly or yearly price ---------- */

const ONE_TIME = /\b(?:(?<!or )one[- ]time|pay once|(?:one|single) (?:non-recurring )?payment|(?<=\d )once)\b/i;
const MONEY = String.raw`(?:(?:US|CA|AU|S)?[$€£¥₹]\s?\d|\b(?:USD|EUR|GBP|CHF|IDR|INR|RON|SGD|JPY|AUD|CAD|BRL|Rp) ?\d|\b\d[\d.,]* ?(?:USD|EUR|GBP|CHF|IDR|INR|RON|SGD|JPY|AUD|CAD|BRL|cents?)\b|\b\d[\d.]*% (?:of|on|to|fee|commission|\w+ fee)\b)`;
const AMOUNT = new RegExp(MONEY, 'i');
// The text opens with the price: "$4.99 a week", "From about $2,500 a year",
// "IDR 25.000 once", "15% of the tax credit".
const OPENS_WITH_AMOUNT = new RegExp(String.raw`^\s*(?:(?:from|about|around|approximately|starts?|starting|at|up to|between|usually|typically) )*${MONEY}`, 'i');
// The vendor shows a price that we do not repeat: "sold at a promotional price".
const SHOWS_OFFER = /\b(?:promotional price|limited offer|sale price)\b/i;
const INCLUDED = /^included (?:with|in)\b/i;
// A seat or a feature set that only comes with a paid plan: "$0" would read as free.
export const withPaidPlan = (t) => !(t.monthly > 0 || t.annualPerMonth > 0) && /^included with a paid\b/i.test(t.limits ?? '');
// A price the vendor makes for the customer. "Custom" also describes features
// ("up to 100 custom domains"), so that word counts only as the plan's name, at
// the start of a clause, or before what is agreed.
const QUOTED_ROW =
  /\b(?:custom (?:\w+ )?(?:quote|pric\w+|contract|terms|plan|annual|business|cost|billing)|quot(?:e|es|ed|ation)|(?:contact|talk to|by|through)[- ](?:sales|vendor)|sales contact|contact \w+ for|price on request|contracted|(?:annual|multi-year) contracts?)\b|(?:^|[;.] )custom\b/i;
const QUOTED_NAME = /\b(?:enterprise|custom)\b/i;

// "Prime renews at $33/year after year 1" is no price of the plan itself.
const withoutRenewal = (text) => text.split(/(?<=[.;])\s+/).filter((part) => !/\brenew(?:s|al)\b (?:at |for |is |costs )?[$€£]\d/i.test(part)).join(' ');

/* What a table prints for a plan without a monthly and a yearly price. The
   notes are read here and never printed: they say which of these it is.
   - "$49 once": bought once, and the amount is on file
   - "—": the row has a price that fits neither column. It stands in the row's
     text ("$0.08/hour", "IDR 25.000 once"), or so far only in a note
   - "one-time": bought once, and only a note has the amount
   - "billed by use", "included" (part of another plan), "custom" (a quote)
   - "not confirmed": none of these, whether the vendor hides the price or we
     could not read it. Never next to a price, in limits or notes */
export function planPriceWord(t, converted = false) {
  const limits = t.limits ?? '';
  const notes = withoutRenewal(t.notes ?? '');
  if (t.once > 0) return `${usdText(t.once, converted)} once`;
  if (OPENS_WITH_AMOUNT.test(limits)) return '—';
  if (t.kind === 'usage') return 'billed by use';
  if (withPaidPlan(t)) return 'included with a paid plan';
  if (INCLUDED.test(t.name) || INCLUDED.test(limits)) return 'included';
  const once = ONE_TIME.test(`${limits}\n${notes}`);
  if (once && AMOUNT.test(notes) && !AMOUNT.test(limits)) return 'one-time';
  if (!(once && AMOUNT.test(limits)) && (QUOTED_NAME.test(t.name) || QUOTED_ROW.test(limits) || QUOTED_ROW.test(notes))) return 'custom';
  return AMOUNT.test(limits) || AMOUNT.test(notes) || SHOWS_OFFER.test(`${limits} ${notes}`) ? '—' : 'not confirmed';
}

/* The price such a row opens with, up to the first semicolon: "$179,000 a year
   for 801 to 1,000 users". For tables that do not print the row's text. */
export function priceInWords(t) {
  if (t.once > 0 || t.monthly != null || t.annualPerMonth != null || !OPENS_WITH_AMOUNT.test(t.limits ?? '')) return null;
  return t.limits.split(';')[0].trim().replace(/\.$/, '');
}

/* ---------- the unit and the currency of a price ---------- */

// Priced for one person whatever the table calls the seat.
const PERSONAL_CATEGORIES = new Set(['audio', 'wellness', 'travel', 'reading', 'education', 'home', 'career']);
// `pricing.basis` as the page prints it. People first: each is one seat.
const SEATS = {
  user: 'user', member: 'user', seat: 'user', person: 'user', license: 'user', 'licensed user': 'user',
  collaborator: 'collaborator', editor: 'editor', maker: 'maker', 'doc maker': 'doc maker', agent: 'agent',
  employee: 'employee', organizer: 'organizer', 'active member': 'active member',
};
const THINGS = {
  channel: 'channel', host: 'host', project: 'project', 'project slot': 'project', site: 'site', inbox: 'inbox', child: 'child',
  computer: 'computer', container: 'container', dyno: 'dyno', product: 'product', service: 'service',
  'connected account': 'connected account', 'connected social account': 'connected account', 'linkedin account': 'LinkedIn account',
};
const unitIn = (basis, units) => {
  const said = (basis ?? '').match(/\bper ([a-z ]+)/gi)?.map((m) => m.slice(4).toLowerCase()) ?? [];
  for (const words of said) for (const unit of Object.keys(units).sort((a, b) => b.length - a.length)) if (words === unit || words.startsWith(`${unit} `)) return units[unit];
  return null;
};

// A row priced per user that is a seat in a team, and no personal plan.
const TEAM_ROW = /\b(?:teams?|business|enterprise|organi[sz]ation)\b/i;
const SAYS_SEAT = /(?:\bper |\/ ?)(?:user|seat|person|member)\b/i;
const isSeat = (t) => TEAM_ROW.test(t.name ?? '') || SAYS_SEAT.test(`${t.limits ?? ''} ${t.notes ?? ''}`);

/* " per user", " per channel", or nothing: a flat price, or a unit nobody
   recorded. The row's own `unit` wins (null = none), then the unit the vendor
   prices by (`pricing.basis`), then the row's `per`. */
function unitOf(app, t) {
  const p = app.pricing ?? {};
  if (t && 'unit' in t) return t.unit ? ` per ${t.unit}` : '';
  const seat = unitIn(p.basis, SEATS);
  const thing = unitIn(p.basis, THINGS);
  const personal = PERSONAL_CATEGORIES.has(app.category);
  if (t == null) return thing ? ` per ${thing}` : personal ? '' : seat ? ` per ${seat}` : p.unit === 'per-seat' ? ' per user' : '';
  // The row says it itself: "Price per host."
  const own = unitIn(t.limits, THINGS);
  if (own && own === thing) return ` per ${own}`;
  // A minimum number of seats: the price is the one for each of them.
  if (t.minSeats > 1 && t.per === 'user' && !thing && !seat) return ' per user';
  if (t.per !== 'user') {
    // The vendor prices by seat, channel or host, and the table does not say
    // so: true for the headline plan, and for the rest when no row says "user".
    if (t !== headlineRow(app) && planTable(app).some((x) => x.per === 'user' && amount(x) > 0)) return '';
    return thing ? ` per ${thing}` : seat && !personal ? ` per ${seat}` : '';
  }
  if (thing && t === headlineRow(app)) return ` per ${thing}`;
  if (personal) return '';
  if (seat) return ` per ${seat}`;
  return p.unit === 'per-seat' || isSeat(t) || (app.priceMonthly == null && planTable(app).some((x) => x.per === 'user' && isSeat(x))) ? ' per user' : '';
}

// "Starter (5 brands)" is "Starter, 5 brands" in there: no brackets in brackets.
const inBrackets = (...parts) => {
  const kept = parts.filter(Boolean).map((part) => part.replace(/ \(([^()]*)\)/g, ', $1'));
  return kept.length ? ` (${kept.join(', ')})` : '';
};

/* What has to be said with a plan's price: "at least 3 seats", "at least 3
   hosts", "first-year price". */
export function conditions(app, t) {
  const unit = unitOf(app, t).replace(/^ per /, '');
  const seats = unit === '' || unit === 'user' ? 'seats' : `${unit}s`;
  return [t.minSeats > 1 ? `at least ${t.minSeats.toLocaleString('en-US')} ${seats}` : null, t.promo, t.condition];
}
/* "the $25/mo yearly rate only in the US": next to that yearly price the amount
   would stand there twice, so the condition is "yearly price only in the US". */
export const nextToYearly = (condition) => condition?.replace(/^the \$[\d.,]+\/mo yearly rate\b/, 'yearly price') ?? null;
const bothConditions = (app, t) => conditions(app, t).map((c) => (twoPrices(app, t)[1] ? nextToYearly(c) : c));
// The plan's name with them, for the brackets after its price or prices.
const planAndConditions = (app, t) => [t.name, ...bothConditions(app, t)];

// The vendor bills in another currency: our dollar figure is a conversion.
const CURRENCIES = {
  EUR: 'euros', GBP: 'British pounds', AUD: 'Australian dollars', SGD: 'Singapore dollars', IDR: 'Indonesian rupiah', RON: 'Romanian lei',
};
export const CONVERTED_CURRENCIES = Object.keys(CURRENCIES);
const convertedFrom = (app, t) => t?.convertedFrom ?? app.pricing?.convertedFrom ?? null;
// Is the price of this row of the plan table a conversion? One plan can be sold
// in dollars and the next one in euros only.
export const rowConverted = (app, t) => convertedFrom(app, t) != null;
/* One rule for every page: a dollar figure we converted, or the vendor's own
   estimate of one, is printed after "about", from $10 up in whole dollars: the
   cents would claim more than an exchange rate can. Below $10 half a dollar is
   a real difference, so the cents stay. */
export const wholeUsd = (n) => (n >= 10 ? Math.round(n) : n);
export const usdText = (n, converted) => (converted ? `about $${formatUsd(wholeUsd(n))}` : `$${formatUsd(n)}`);
const usd = (app, t, n) => usdText(n, rowConverted(app, t));
// `chargedLocally`: the price list is in that currency, the bill in the buyer's own.
const billedIn = (app, t) =>
  convertedFrom(app, t) ? `${app.pricing?.chargedLocally ? 'listed' : 'billed'} in ${CURRENCIES[convertedFrom(app, t)]}` : null;

/* What a year costs when `perMonth` is a yearly price divided by twelve. A
   dollar figure in the pricing text that comes to it wins ("$35.99" for 3.00);
   one that nearly does means the fields disagree. Else only what can be told to
   the cent: 16.58 comes from $199, but 4.13 may be $49.50 or $49.60. Null when
   nothing is sure, and for a converted price. */
const DOLLARS = /(?:\$|\bUSD ?)([\d,]+(?:\.\d+)?)|\b([\d,]+(?:\.\d+)?) ?USD\b/g;
export function yearTotal(app, t, perMonth) {
  if (convertedFrom(app, t)) return null;
  const p = app.pricing ?? {};
  const fits = (year) => Math.abs(year / 12 - perMonth) < 0.0051;
  const text = [t?.yearText, t?.notes, t?.limits, p.native, p.basis, p.notes, p.billingTerms].filter(Boolean).join(' ');
  const near = [...text.matchAll(DOLLARS)]
    .map((m) => Number((m[1] ?? m[2]).replace(/,/g, '')))
    .filter((year) => Math.abs(year / 12 - perMonth) < perMonth * 0.02);
  if (near.length) return near.find(fits) ?? null;
  const whole = Math.round(perMonth * 12);
  if (fits(whole)) return whole;
  // $7.49 and $7.50 are prices a vendor quotes by the month.
  const cents = Math.round(perMonth * 100);
  return cents % 5 === 0 || cents % 10 === 9 ? Math.round(cents * 12) / 100 : null;
}

// "$8.25 a month, billed yearly at $99": a price that exists only that way.
function onlyYearly(app, t, perMonth) {
  const total = yearTotal(app, t, perMonth);
  return `${usd(app, t, perMonth)}${unitOf(app, t)} a month, billed yearly${total ? ` at $${formatUsd(total)}` : ''}`;
}

/* A yearly plan sold in steps of team size: "$950 a year for 1 to 10 users".
   Everybody in the step pays the same, so there is no price per user. */
export const yearlySteps = (t) => (t?.yearlyTotal ? `$${formatUsd(t.yearlyTotal.price, { grouped: true })} a year for 1 to ${t.yearlyTotal.upTo} users` : null);

// "$15 per user a month" and "$12 a month billed yearly", the second where it exists
function twoPrices(app, t) {
  if (!(t.monthly > 0)) return [onlyYearly(app, t, t.annualPerMonth), null];
  const yearly = t.annualPerMonth > 0 && t.annualPerMonth < t.monthly ? `${usd(app, t, t.annualPerMonth)} a month billed yearly` : yearlySteps(t);
  return [`${usd(app, t, t.monthly)}${unitOf(app, t)} a month`, yearly];
}
const joined = ([first, second]) => (second ? `${first}, or ${second}` : first);
const bothPrices = (app, t) => joined(twoPrices(app, t));

// "$6 per user a month": the same without the second billing.
const onePrice = (app, t) => `${usd(app, t, amount(t))}${unitOf(app, t)} a month${t.monthly > 0 ? '' : ' billed yearly'}`;

/* ---------- the app's own price ---------- */

/* The day behind a figure. The headline price has its own (`checkedOn`); every
   other figure of the table has the table's (`tiersCheckedOn`), and so has the
   headline when the table is the newer reading of the same figure. */
const checkedOn = (date) => (date ? `checked ${date}` : null);
const tableDay = (app) => app.pricing?.tiersCheckedOn ?? app.pricing?.checkedOn ?? null;
/* A price that was read after the rest of its table has the day of that update
   (`tiersPricesUpdatedOn`); the row names it in `updatedPrices`. */
const priceDay = (app, t, field) =>
  app.pricing?.tiersPricesUpdatedOn && t?.updatedPrices?.includes(field) ? app.pricing.tiersPricesUpdatedOn : tableDay(app);
const mainField = (t) => (t.monthly > 0 ? 'monthly' : 'annualPerMonth');
const mainDay = (app, t) => priceDay(app, t, mainField(t));
// Several prices in one sentence with one day: the oldest reading among them.
const oldestDay = (days) => days.filter(Boolean).sort()[0] ?? null;
const headDay = (app, row, field) => {
  const own = app.pricing?.checkedOn ?? null;
  const table = app.pricing?.tiersCheckedOn ? priceDay(app, row, field) : null;
  return row && table && (!own || table > own) ? table : (own ?? table);
};
/* The line under a plan table: one day, or two when prices were read later. */
export function tableDays(app, word) {
  const { tiersCheckedOn: table, tiersPricesUpdatedOn: prices } = app.pricing;
  return prices ? `plans and limits checked ${table} · latest price update ${prices}` : `${word} ${table}`;
}
/* A price with the facts in brackets after it, the day last. The second price
   (the other billing) comes from the table: when its day is another one, it gets
   its own, so that no figure carries a newer day than its reading. */
function dated(app, [first, second], day, given, secondDay = tableDay(app)) {
  const facts = second ? given.map((fact) => nextToYearly(fact)) : given;
  if (second && secondDay !== day) return `${first}${inBrackets(...facts, checkedOn(day))}, or ${second}${inBrackets(checkedOn(secondDay))}`;
  return `${joined([first, second])}${inBrackets(...facts, checkedOn(day))}`;
}

// The day of the price that stands second with a plan: the yearly one, or the
// monthly one next to a headline that is the yearly one.
const secondDay = (app, t, first = mainField(t)) => priceDay(app, t, first === 'monthly' ? 'annualPerMonth' : 'monthly');
// The days of the prices bothPrices() gives, one or two.
const priceDays = (app, t) => [mainDay(app, t), ...(twoPrices(app, t)[1] ? [secondDay(app, t)] : [])];
// Both prices of a plan with its name and conditions, and their day or days.
const planDated = (app, t) => dated(app, twoPrices(app, t), mainDay(app, t), [...planAndConditions(app, t), billedIn(app, t)], secondDay(app, t));

// Stand-ins the data uses when the vendor's plan has no name.
const UNNAMED_PLAN = /^(?:typical )?paid plan$/i;

// "monthly, billed annually", "annual-equivalent per user", "annual
// subscription"; not "monthly; annual option is ...".
const BILLED_YEARLY = /^[^;]*\b(?:annual|annually|yearly)\b/i;

/* `pricing.product` names the product when the plan table covers one part of a
   suite ("Superhuman Mail").
   A page about two products ("Shots.so / Xnapper") gives the price of one:
   the one its plan names, else the first. */
export function pricedName(app) {
  if (app.pricing?.product) return app.pricing.product;
  const names = app.name.split(' / ');
  const plan = `${app.pricing?.plan ?? ''} ${headlineRow(app)?.name ?? ''}`.toLowerCase();
  return names.find((n) => plan.includes(n.toLowerCase())) ?? names[0];
}

/* Who a price clause is about, on a page that calls the app `name`: that name,
   or the product the price belongs to when it is another one ("Xnapper" on the
   page of Shots.so, "Superhuman Mail"). A pair is two products when the plan
   table has rows of the first one too; else it is one product that was renamed. */
export function priceSubject(app, name) {
  if (app.pricing?.product) return app.pricing.product;
  const first = (app.name ?? name).split(' / ')[0];
  const priced = app.name ? pricedName(app) : first;
  const two = priced !== first && planTable(app).some((t) => t.name.toLowerCase().includes(first.toLowerCase()));
  return two ? priced : name;
}

// The row of the plan table that carries priceMonthly.
function headlineRow(app) {
  const price = app.priceMonthly;
  const plan = UNNAMED_PLAN.test(app.pricing?.plan ?? '') ? '' : (app.pricing?.plan ?? '').toLowerCase();
  for (const field of ['monthly', 'annualPerMonth']) {
    const hits = plansOf(app).filter((t) => same(t[field], price));
    const named = plan && hits.find((t) => t.name && (plan.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(plan)));
    if (hits.length) return named || hits.find(isPlan) || hits[0];
  }
  return null;
}

/* The app's one headline price (priceMonthly) with the plan it belongs to.
   The plan table adds the plan's name, the yearly-billing price and the newer
   check date; the headline is sometimes the yearly-billing price itself. Null
   when the only monthly figure is an add-on to something bought once. */
function headline(app) {
  if (!hasLivePrice(app)) return null;
  const p = app.pricing ?? {};
  const price = app.priceMonthly;
  if (p.unit === 'one-time') return null;
  const row = headlineRow(app);
  if (row?.kind === 'add-on') return null;
  if (row) {
    const monthly = same(row.monthly, price);
    const short = `${usd(app, row, price)}${unitOf(app, row)} a month${monthly ? '' : ' billed yearly'}`;
    const prices = monthly ? twoPrices(app, row) : row.monthly > 0 ? [short, `${usd(app, row, row.monthly)} billed monthly`] : [onlyYearly(app, row, price), null];
    return { prices, short, yearly: !monthly, row, plan: row.name, conditions: conditions(app, row), checked: headDay(app, row, monthly ? 'monthly' : 'annualPerMonth'), second: secondDay(app, row, monthly ? 'monthly' : 'annualPerMonth') };
  }
  const yearly = BILLED_YEARLY.test(p.basis ?? '');
  const short = `${usd(app, null, price)}${unitOf(app, null)} a month${yearly ? ' billed yearly' : ''}`;
  return { prices: [yearly ? onlyYearly(app, null, price) : short, null], short, yearly, row: null, plan: p.plan && !UNNAMED_PLAN.test(p.plan) ? p.plan : null, conditions: [], checked: p.checkedOn };
}

// A plan that costs less than the headline one: the headline is then a middle
// plan, and no sentence may read as if it were the way in.
function cheaperPlan(app, head) {
  const low = cheapestPlan(app);
  if (!low || low === head.row) return null;
  const price = app.priceMonthly;
  if (amount(low) >= price - 0.011) return null;
  // A yearly headline against a monthly price elsewhere is not a comparison.
  return head.row && head.row.monthly > 0 && low.monthly > 0 && low.monthly >= head.row.monthly ? null : low;
}

/* Bought once: the licences with a price. A product counts as sold that way
   when the data says so or when no plan is billed by the month or the year. */
export const licences = (app) => plansOf(app).filter((t) => t.once > 0 && isPlan(t)).sort((a, b) => a.once - b.once);
export const soldOnce = (app) =>
  app.pricing?.unit === 'one-time' || (licences(app).length > 0 && headline(app) == null && pricedPlans(app).length === 0);

// A licence for good next to the subscriptions; packs of pages or credits are not one.
const FOR_GOOD = /\b(?:lifetime|forever|perpetual)\b/i;
const lifetime = (app) => licences(app).find((t) => FOR_GOOD.test(`${t.name} ${t.limits ?? ''}`)) ?? null;

// A cheaper licence whose price we don't have (`once: null`): no "from" then.
const cheaperUnknown = (app) => planTable(app).some((t) => t.once === null);

/* The day of the prices that are paid once: the older one of the cheapest and
   the dearest license. With one license that is the one `pricing.plan` names,
   the price has its own day. */
const onceDay = (app) => {
  const list = licences(app);
  if (list.length === 1 && list[0].name === app.pricing?.plan) return headDay(app, list[0], 'once');
  return list.length ? oldestDay([list[0], list.at(-1)].map((t) => priceDay(app, t, 'once'))) : tableDay(app);
};

function oncePrice(app) {
  const p = app.pricing ?? {};
  const list = licences(app);
  if (!list.length) {
    // One price per document or per use, with no single figure: "$19, $29 or $89 per document".
    const each = planTable(app).find((t) => t.rate);
    if (each) return { text: `costs ${each.rate}`, plan: null };
    const once = p.once ?? app.priceMonthly;
    const what = p.passDays ? `for a ${p.passDays}-day pass` : 'once';
    return once > 0 ? { text: `costs ${usd(app, null, once)} ${what}`, plan: p.passDays ? null : p.plan } : { text: 'is sold as a one-time purchase', plan: p.plan };
  }
  const [low, top] = [list[0], list.at(-1)];
  if (cheaperUnknown(app)) {
    return { text: `costs ${usd(app, low, low.once)} once${inBrackets(...planAndConditions(app, low))}${low === top ? '' : ` or ${usd(app, top, top.once)}${inBrackets(...planAndConditions(app, top))}`}`, plan: null };
  }
  // A pass runs out: nobody buys the product for good with one.
  const bought = list.every((t) => /\bpass$/i.test(t.name)) ? 'is sold as passes' : 'is bought once';
  return same(low.once, top.once)
    ? { text: `costs ${usd(app, low, low.once)} once`, plan: list.length === 1 ? planAndConditions(app, low).filter(Boolean).join(', ') : null }
    : { text: `${bought}, from ${usd(app, low, low.once)}${inBrackets(...planAndConditions(app, low))} to ${usd(app, top, top.once)}${inBrackets(...planAndConditions(app, top))}`, plan: null };
}

/* What `pricing.native` says when the product is bought once and no field has
   the figure: "$9 once", "IDR 25.000". */
const NATIVE_ONCE = /^\$([\d,]+(?:\.\d+)?) once$/i;
const NATIVE_OTHER = /^(?:[A-Z]{3} |[£€])\d[\d.,]*$/;
const isCreditPack = (app) => /\bone-time credit packs?\b/i.test(app.pricing?.basis ?? '');
// "one-time pass for 30 days"
export const daysOfPass = (app) => app.pricing?.passDays ?? (Number(app.pricing?.basis?.match(/\bpass for (\d+) days\b/i)?.[1]) || null);

// The same for the page's own text, where there is room for what is stored.
function onceSentence(app) {
  const p = app.pricing ?? {};
  const known = oncePrice(app);
  if (licences(app).length || known.text.includes('$')) return known;
  const native = (p.native ?? '').trim();
  const days = daysOfPass(app);
  if (NATIVE_ONCE.test(native)) return { text: `costs ${native.replace(/ once$/i, '')} once${days ? ` for ${days} days` : ''}`, plan: p.plan };
  if (isCreditPack(app)) return { text: `sells one-time credit packs${NATIVE_OTHER.test(native) && p.plan ? `: ${p.plan} costs ${native}` : ''}`, plan: null };
  return known;
}

// And in a few words: "$9 once", "$5 once for 30 days", "from $20 once",
// "from $3.99 for a 3-day pass", "$259 once (All Platforms)".
function onceLabel(app) {
  const p = app.pricing ?? {};
  const list = licences(app);
  const days = daysOfPass(app);
  const term = days ? ` for ${days} days` : '';
  if (list.length) {
    const main = days ? list.find((t) => t.name === p.plan) : null;
    if (main) return `${usd(app, main, main.once)} once${term}`;
    const low = usd(app, list[0], list[0].once);
    if (cheaperUnknown(app)) return `${low} once (${list[0].name})`;
    const pass = /^\d+-day pass$/i.test(list[0].name);
    return `${same(list[0].once, list.at(-1).once) ? '' : 'from '}${low} ${pass ? `for a ${list[0].name}` : 'once'}`;
  }
  const each = planTable(app).find((t) => t.rate);
  if (each) return each.rate;
  const once = p.once ?? app.priceMonthly;
  if (once > 0) return `${usd(app, null, once)} once${term}`;
  const native = (p.native ?? '').trim();
  if (NATIVE_ONCE.test(native)) return `${native}${term}`;
  if (NATIVE_OTHER.test(native)) return `${native} once`;
  return isCreditPack(app) ? 'one-time credit packs' : 'one-time purchase';
}

/* A vendor that takes a cut instead of a subscription, in the words of
   `pricing.basis`: "transaction-based", "commission per ticket sold",
   "percentage of recovered flight compensation". Null for everybody else. */
function saleFee(app) {
  const basis = app.pricing?.basis ?? '';
  if (/^percentage of /i.test(basis)) return `charges a ${basis.toLowerCase()}`;
  if (!/\b(?:transaction|revenue share|commission|percentage)\b/i.test(basis)) return null;
  return `charges a fee on each ${basis.match(/\bper (booking|ticket)\b/i)?.[1].toLowerCase() ?? 'sale'}`;
}

/* Billed by use: the row for it comes before any plan with a price, and the
   app has no headline price. The plans after it are bigger packages, never the
   way in. */
const SAYS_USAGE = /\b(?:no platform fee|per-second|usage[- ]based|metered)\b/i;
const isUsageRow = (app, t) =>
  t.kind === 'usage' || BY_USE.test(t.name ?? '') || (app.pricing?.unit === 'usage' && isPlan(t) && !(amount(t) > 0) && SAYS_USAGE.test(t.limits ?? ''));
function byUse(app) {
  if (app.priceMonthly != null) return false;
  const first = plansOf(app).find((t) => isUsageRow(app, t) || (isPlan(t) && amount(t) > 0));
  // With a price for the use and plans next to it, both are named (rowByUse).
  return first != null && isUsageRow(app, first) && !((first.rate || first.once > 0) && cheapestPlan(app));
}

/* A way in without a subscription, next to plans that have one: a row the
   customer pays by use, by credit or by the pack. The plans alone would make
   the product look dearer than it is. The row's price is its `rate` ("$10 per
   hour of audio"), or what the pack costs once; without either the sentence
   only says that this way exists. A $0 row counts when it goes on after its
   free amounts, which its `kind` or its `rate` says. */
const NO_SUBSCRIPTION = /\bpay[- ]?(?:as[- ]?you[- ]?go|per[- ]use)\b|\bno monthly fee\b/i;
// "5% platform fee on all payment types": a cut of the customer's own income, not a price for the use.
const CUT_OF_SALES = /^[\d.]+% (?:platform )?fee\b/i;
// Billed by use, but no other way to buy the app itself.
const NOT_FOR_ALL = /\bseparate product\b|\beligible enterprises only\b/i;
function rowByUse(app) {
  if (byUse(app) || soldOnce(app) || isClosedToNew(app) || !cheapestPlan(app)) return null;
  const rows = planTable(app).filter((t) => {
    if (t.monthly > 0 || t.annualPerMonth > 0 || RESTRICTED_PLAN.test(t.name ?? '') || CUT_OF_SALES.test(t.limits ?? '') || NOT_FOR_ALL.test(t.limits ?? '')) return false;
    if (t.kind !== undefined && t.kind !== 'usage') return false;
    if (t.rate || t.kind === 'usage') return true;
    return t.monthly !== 0 && (NO_SUBSCRIPTION.test(t.name ?? '') || NO_SUBSCRIPTION.test(t.limits ?? ''));
  });
  return rows.find((t) => t.rate) ?? lowest(rows.filter((t) => t.once > 0), (t) => t.once) ?? rows[0] ?? null;
}
const rateOf = (app, t) => t.rate ?? (t.once > 0 ? `${usd(app, t, t.once)} once` : null);
// "Without a subscription, it costs $1 per credit (Pro)."
function byUseSentence(app, day = null) {
  const t = rowByUse(app);
  if (!t) return null;
  const rate = rateOf(app, t);
  if (t.monthly === 0) return `Above the free amounts, ${t.name} ${rate ? `costs ${rate}` : 'bills by use'}.`;
  return rate ? `Without a subscription, it costs ${rate}${inBrackets(t.name, day)}.` : `It can also be paid by use, without a subscription${inBrackets(t.name)}.`;
}

/* The rate a vendor charges by use, as `pricing.native` has it: "0.07 USD per
   conversion" -> "$0.07 per conversion", "$0.10/GB of documents", "6.5% + 0.25
   EUR per ticket". Null when it holds anything else. */
function useRate(app) {
  const native = (app.pricing?.native ?? '').trim();
  const m = native.match(/^(?:\$([\d.]+)|([\d.]+) USD)( per |\/| for )([\w ]{2,40})$/);
  if (m && !/^(?:mo|month|yr|year|user|seat)\b/i.test(m[4])) return `$${m[1] ?? m[2]}${m[3]}${m[4]}`;
  return /^[\d.]+% [\w .+]{2,40}$/.test(native) ? native : null;
}

/* The day the page gives next to the main price (the open data gives the same). */
export function mainPriceDay(app) {
  const own = app.pricing?.checkedOn ?? null;
  if (isGone(app) || isRepurposed(app)) return own;
  return (soldOnce(app) ? onceDay(app) : headline(app)?.checked) ?? own;
}

/* One sentence with the price, for the top of the app page and as the start of
   the cost answer. Null when there is no figure to give, and for a product
   that is gone or was replaced (the page has its own wording for those). */
export function priceSentence(app) {
  if (isGone(app) || isRepurposed(app)) return null;
  const p = app.pricing ?? {};
  const name = pricedName(app);
  const extra = app.paidExtra ? headline(app) : null;
  if (extra) return `${name} itself is free; ${app.paidExtra} costs ${dated(app, extra.prices, extra.checked, [], extra.second)}.`;
  const tableDate = checkedOn(tableDay(app));
  if (soldOnce(app)) {
    const once = onceSentence(app);
    return `${name} ${once.text}${inBrackets(once.plan, billedIn(app, licences(app)[0]), checkedOn(onceDay(app)))}.`;
  }
  const head = headline(app);
  if (head) {
    const facts = [head.plan, ...head.conditions, billedIn(app, head.row)];
    if (isClosedToNew(app)) return `${name} costs existing customers ${dated(app, head.prices, head.checked, facts, head.second)}.`;
    const low = cheaperPlan(app, head);
    if (!low) return `${name} costs ${dated(app, head.prices, head.checked, facts, head.second)}.`;
    const from = `${name} has paid plans from `;
    if (!head.plan) return `${from}${planDated(app, low)}.`;
    // Two readings, two days; one reading, one day at the end.
    const lowDays = priceDays(app, low);
    const old = lowDays.some((d) => d !== head.checked);
    // One of the two may be a conversion and the other the vendor's own dollars.
    const [lowIn, headIn] = [billedIn(app, low), billedIn(app, head.row)];
    const lowFacts = [...planAndConditions(app, low), lowIn !== headIn ? lowIn : null];
    const lowPrices = old ? dated(app, twoPrices(app, low), lowDays[0], lowFacts, lowDays[1]) : `${bothPrices(app, low)}${inBrackets(...lowFacts)}`;
    return `${from}${lowPrices}; ${head.plan} costs ${dated(app, head.prices, head.checked, [...head.conditions, headIn], head.second)}.`;
  }
  // Closed to new customers and no price they still pay: nothing to start from.
  if (isClosedToNew(app)) return null;
  if (byUse(app)) {
    const rate = useRate(app);
    return `${name} ${saleFee(app) ?? 'bills by usage'}${rate ? `: ${rate}` : ''}${inBrackets(rate ? checkedOn(p.checkedOn) : tableDate)}.`;
  }
  const low = cheapestPlan(app);
  if (!low) return null;
  const from = planDated(app, low);
  const use = rowByUse(app);
  if (use) {
    const rate = rateOf(app, use);
    return rate
      ? `${name} costs ${rate}${use.monthly === 0 ? ' above its free amounts' : ' without a subscription'}${inBrackets(use.name)}; subscriptions start at ${from}.`
      : `${name} has subscriptions from ${from}.`;
  }
  return pricedPlans(app).length === 1
    ? `${name} has one paid plan with a listed price, at ${from}.`
    : `${name} has paid plans from ${from}.`;
}

// "4,800 USD a year", on an app without a monthly figure.
const yearlyFee = (app) => app.pricing?.native?.match(/^([\d,]+) USD (?:a|per) year$/)?.[1] ?? null;
const QUOTED = /\b(?:custom|quote|quoted|contract)\b/i;

/* The day behind the short price of an app without a headline price, for lists:
   the plan or the licence it names. */
export const listPriceDay = (app) => {
  const low = soldOnce(app) ? null : cheapestPlan(app);
  return low ? mainDay(app, low) : soldOnce(app) ? onceDay(app) : tableDay(app);
};

// The plan behind "from $29/mo", for an app without a headline price.
const fromPlan = (app) => (app.priceMonthly != null || isClosedToNew(app) || byUse(app) || rowByUse(app)?.rate ? null : cheapestPlan(app));

/* The price in a few words, for the top of the app page and its alternatives
   page: "$24/mo", "$8.25/mo, billed yearly ($99)", "$9 once", "from $29/mo",
   "price on request", "charged by use". Lists print it through listPrice. */
export function priceText(app) {
  if (isGone(app) || isRepurposed(app)) return priceLabel(app);
  if (soldOnce(app)) return onceLabel(app);
  const p = app.pricing ?? {};
  const billedYearly = (t, perMonth) => {
    const total = yearTotal(app, t, perMonth);
    return `, billed yearly${total ? ` ($${formatUsd(total)})` : ''}`;
  };
  const head = headline(app);
  const own = `${usd(app, head?.row, app.priceMonthly)}/mo`;
  if (head) return `${own}${head.yearly ? billedYearly(head.row, app.priceMonthly) : ''}`;
  if (app.priceMonthly != null) return own;
  if (isClosedToNew(app)) return 'closed to new customers';
  const fee = saleFee(app)?.replace(/^charges /, '');
  if (byUse(app)) return useRate(app) ?? fee ?? 'charged by use';
  if (rowByUse(app)?.rate) return useRate(app) ?? 'charged by use';
  const low = fromPlan(app);
  if (low) return `${pricedPlans(app).length > 1 ? 'from ' : ''}${usd(app, low, amount(low))}/mo${low.monthly > 0 ? '' : billedYearly(low, low.annualPerMonth)}`;
  if (useRate(app)) return useRate(app);
  if (yearlyFee(app)) return `$${yearlyFee(app)} a year`;
  if (/^included with /i.test(p.basis ?? '')) return /^included with /i.test(p.native ?? '') ? p.native.replace(/^I/, 'i') : p.basis.replace(/^I/, 'i');
  if ((p.currency ?? 'USD') !== 'USD') return 'no US dollar price';
  if (fee) return fee;
  if (p.unit === 'usage') return 'charged by use';
  if (p.unit === 'custom' && QUOTED.test(p.basis ?? '')) return 'price on request';
  return 'not confirmed';
}

/* The same in a list of apps, where the word "price" does not stand next to
   it. `short` is for narrow columns: a monthly price stays "$8.25/mo" there,
   or "about $27/mo". */
export function listPrice(app, { short = false } = {}) {
  if (short && app.priceMonthly != null) return hasLivePrice(app) && isConverted(app) ? `${usdText(app.priceMonthly, true)}/mo` : priceLabel(app, { grouped: true });
  const text = priceText(app);
  return text === 'not confirmed' ? 'price not confirmed' : text;
}

/* The number of that text, for sorting a list by spend, and whether a team pays
   it for each person. Null when the text has no price by the month: bought once,
   billed by use, on request. */
export function listSpend(app) {
  if (isGone(app) || isRepurposed(app) || soldOnce(app)) return null;
  if (app.priceMonthly != null) return { amount: app.priceMonthly, perSeat: app.pricing?.unit === 'per-seat' };
  const low = fromPlan(app);
  return low && { amount: amount(low), perSeat: Object.values(SEATS).includes(unitOf(app, low).replace(/^ per /, '')) };
}

// Is the headline price a conversion from the vendor's own currency?
export const isConverted = (app) => convertedFrom(app, headlineRow(app)) != null;

/* The headline price in a description, with the unit it is charged by as in the
   answers: "$12.99/mo", "$24 per user a month", "about $5.47/mo billed yearly".
   With the year where asked: "$8.25/mo billed yearly ($99/yr)", and for a plan
   sold both ways "$24 per user a month, or $240 billed yearly". A yearly amount
   is only ever what the vendor bills for one, never twelve months added up;
   where its total is not known to the cent the text gives the monthly rate. */
export function monthlyText(app, { year = false } = {}) {
  const head = headline(app);
  const row = head?.row ?? null;
  const unit = head ? unitOf(app, row) : '';
  const converted = isConverted(app);
  const text = `${usdText(app.priceMonthly, converted)}${unit ? `${unit} a month` : '/mo'}${head?.yearly ? ' billed yearly' : ''}`;
  if (!year) return text;
  if (head?.yearly) {
    const total = yearTotal(app, row, app.priceMonthly);
    return total ? `${text} ($${formatUsd(total)}/yr)` : text;
  }
  if (!(row?.annualPerMonth > 0 && row.annualPerMonth < row.monthly)) return text;
  const bill = yearTotal(app, row, row.annualPerMonth);
  return `${text}, or ${bill ? `$${formatUsd(bill)}` : `${usdText(row.annualPerMonth, converted)}${unit ? ' a month' : '/mo'}`} billed yearly`;
}

/* A year of the app's price as text, for the page's "you'd save": the amount
   the vendor bills when it sells by the year ($199, where twelve times $16.58
   is $198.96). */
export function yearlyText(app) {
  const head = headline(app);
  const total = head?.yearly ? yearTotal(app, head.row, app.priceMonthly) : null;
  if (isConverted(app)) return formatUsd(wholeUsd(total ?? app.priceMonthly * 12));
  return total ? formatUsd(total) : formatYearly(app, { grouped: true });
}

const notConfirmed = (app) => `This page has no confirmed price for ${pricedName(app)} today.`;

// No figure to give: say why, from the way the vendor charges.
function noPrice(app) {
  const p = app.pricing ?? {};
  const name = pricedName(app);
  const basis = p.basis ?? '';
  const rate = useRate(app);
  const checked = inBrackets(checkedOn(p.checkedOn));
  if (rate && isCreditPack(app)) return `${name} sells one-time credit packs: ${rate}${checked}.`;
  if (rate) return `${name} ${saleFee(app) ?? 'bills by usage'}: ${rate}${checked}. It lists no fixed monthly price.`;
  const yearly = yearlyFee(app);
  if (yearly) return `${name} costs $${yearly} a year${/\bplus usage\b/i.test(basis) ? ' plus usage' : ''}${checked}.`;
  if (/^included with /i.test(basis)) return `${name} is ${basis.charAt(0).toLowerCase()}${basis.slice(1)}${checked}.`;
  // Sold in other currencies only: no figure, and no claim that it depends on usage.
  if ((p.currency ?? 'USD') !== 'USD') return `${name} has no US dollar price today.`;
  if (saleFee(app)) return `${name} ${saleFee(app)} and lists no fixed monthly price.`;
  if (isClosedToNew(app)) return `${name} has no paid plans for new customers.`;
  if (p.unit === 'usage') return `${name} bills by usage and lists no fixed monthly price.`;
  if (p.unit === 'custom' && QUOTED.test(basis)) return `${name} does not publish its prices; the vendor quotes them on request.`;
  return notConfirmed(app);
}

/* "How much does X cost?" for an app that is still sold: the price sentence,
   then the top plan. */
export function costAnswer(app) {
  const first = priceSentence(app);
  if (!first) return noPrice(app);
  const out = [first];
  if (isClosedToNew(app)) return first;
  const low = cheapestPlan(app);
  const top = topPlan(app);
  const head = headline(app);
  // The rest comes from the table: it says its day unless the first sentence has that one day only.
  const said = [...new Set(first.match(/(?<=\bchecked )\d{4}-\d{2}-\d{2}/g) ?? [tableDay(app)])];
  const other = (date) => (said.length === 1 && said[0] === date ? null : checkedOn(date));
  const lowDay = low && other(oldestDay(priceDays(app, low)));
  if (soldOnce(app)) {
    if (low) out.push(`Its listed subscriptions start at ${bothPrices(app, low)}${inBrackets(...planAndConditions(app, low), lowDay)}.`);
  } else if (byUse(app)) {
    if (low) out.push(`Plans with a fixed price start at ${bothPrices(app, low)}${inBrackets(...planAndConditions(app, low), lowDay)}.`);
  } else {
    // Without a headline price the first sentence has the rate already.
    if (byUseSentence(app) && (head || !rateOf(app, rowByUse(app)))) out.push(byUseSentence(app, other(priceDay(app, rowByUse(app), 'once'))));
    if (top?.name && app.pricing?.unit !== 'usage' && !same(amount(top), amount(low)) && top !== head?.row && amount(top) > (app.priceMonthly ?? 0)) {
      out.push(`The top listed price is ${top.name} at ${onePrice(app, top)}${inBrackets(...conditions(app, top), other(mainDay(app, top)))}.`);
    }
    const life = lifetime(app);
    if (life) {
      out.push(`It can also be bought once, for ${usd(app, life, life.once)}${inBrackets(...planAndConditions(app, life), other(priceDay(app, life, 'once')))}.`);
    }
    if (app.pricing?.unit === 'usage' && !byUseSentence(app)) out.push('What you pay also depends on usage.');
  }
  // A note whose prices the sentences above give already says nothing new.
  const note = app.pricing?.priceNote;
  const inNote = note?.match(/\$[\d,.]*\d/g) ?? [];
  if (note && !(inNote.length && inNote.every((x) => new RegExp(`\\${x.replaceAll('.', '\\.')}(?![\\d.,]*\\d)`).test(out.join(' '))))) out.push(note);
  return out.join(' ');
}

/* The price comes from somebody else's page: the sentence that says whose and
   from which month. Null when the vendor's own page is the source. */
export const reportedBy = (app) => (/^Price as reported by /.test(app.pricing?.priceNote ?? '') ? app.pricing.priceNote : null);

/* The price as the end of "X itself ...", for a sentence on another subject:
   " costs $15 per user a month", " has paid plans from $39 a month", ", once
   $24 a month, is no longer available". Empty when there is nothing to say. */
export function priceClause(app) {
  // Without a past price there is nothing to add to the page's own line on how
  // the product ended (one retired in the US only is still sold elsewhere).
  if (isGone(app)) return app.priceMonthly != null ? `, once ${lastPrice(app)} a month, is no longer available` : '';
  if (isRepurposed(app)) return app.priceMonthly != null ? ` was last seen at ${lastPrice(app)} a month` : '';
  if (soldOnce(app)) return ` ${oncePrice(app).text}`;
  const head = headline(app);
  if (head && app.paidExtra) return ` is free; ${app.paidExtra} costs ${head.short}`;
  if (head && isClosedToNew(app)) return ` costs existing customers ${head.short}`;
  if (!head && isClosedToNew(app)) return ' is closed to new customers';
  const use = head ? null : rowByUse(app);
  if (use && rateOf(app, use)) return ` costs ${rateOf(app, use)}${use.monthly === 0 ? ' above its free amounts' : ' without a subscription'}`;
  const low = head ? cheaperPlan(app, head) : byUse(app) ? null : cheapestPlan(app);
  const until = app.closesOn ? ` until it closes in ${monthName(app.closesOn)}` : '';
  if (low) return ` has paid plans from ${onePrice(app, low)}${inBrackets(...conditions(app, low))}${until}`;
  if (head) return ` costs ${head.short}${inBrackets(...head.conditions)}${until}`;
  const fee = saleFee(app);
  return fee ? ` ${fee}` : byUse(app) ? ' bills by usage' : '';
}

// "2027-03-01" -> "March 2027"
const monthName = (day) => new Date(`${day}T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/* Does "X costs $12.50/mo", all a meta description has room for, need more
   words? Yes when the headline is a middle plan, depends on something, or
   will not be sold for long: the description then uses priceClause. */
export function needsPriceClause(app) {
  if (!hasLivePrice(app) || app.paidExtra || isClosedToNew(app)) return false;
  const head = headline(app);
  if (!head) return priceClause(app) !== '';
  return cheaperPlan(app, head) != null || head.conditions.some(Boolean) || typeof app.closesOn === 'string';
}

/* The same for an app without a headline price, in its meta description:
   "costs $59.99 once", "has paid plans from $29 a month". */
export function noFixedPriceClause(app) {
  if ((app.pricing?.currency ?? 'USD') !== 'USD') return 'has no US dollar price';
  return priceClause(app).trim() || (app.pricing?.unit === 'usage' ? 'has usage-based pricing' : `has no ${noPrice(app) === notConfirmed(app) ? 'confirmed' : 'fixed'} price on this page`);
}

/* The paid side of an older free-tier sentence: "Plus costs $12 a month
   (checked 2026-08-01)." */
export function paidPlanSentence(app) {
  const head = headline(app);
  if (!head) return '';
  const low = isClosedToNew(app) ? null : cheaperPlan(app, head);
  if (low) return `Paid plans start at ${planDated(app, low)}.`;
  const name = head.plan ?? 'The paid plan';
  return `${name} costs ${dated(app, head.prices, head.checked, [...head.conditions, billedIn(app, head.row)], head.second)}.`;
}

/* ---------- "Is X free?" ---------- */

// Plan tables checked before this day are too old to state a free plan and
// its limits as a fact.
export const FREE_ANSWER_SINCE = '2026-12-01';

// "14-day trial", "up to 30-day free trial", "a one-week trial", and what it asks for.
function trialText(caps) {
  const text = trialLength(caps);
  const price = text && caps.match(/\btrial for (\$[\d.]+)/i)?.[1];
  const card = text && /(?<!\b(?:no|without a) (?:[a-z]+ )?)\bcard (?:is )?required\b|\b(?:needs|requires|takes) a (?:\w+ )?card\b/i.test(caps);
  return text && `${text}${price ? ` for ${price}` : ''}${card ? ' that needs a card' : ''}`;
}
function trialLength(caps) {
  if (/\bno (?:free tier or )?(?:free )?trial\b/i.test(caps)) return null;
  const m = caps.match(/\b(up to )?(\d+|one|two)-(day|week|month) (?:[A-Za-z-]+ ){0,2}trial\b/i);
  if (m) {
    const [, upTo, n, unit] = m;
    if (upTo) return `a free trial of up to ${n} ${unit}s`;
    return `${/^(?:8|11|18|8\d)$/.test(n) ? 'an' : 'a'} ${n}-${unit.toLowerCase()} trial`;
  }
  return /(?:^|; ?)(?:a )?free trial\b/i.test(caps) ? 'a free trial' : null;
}

export const NOT_A_FREE_PLAN = /^no\b|\bno (?:[a-z-]+ ){0,2}free (?:tier|plan)\b|^\$0(?!;)|\$0 base plan|\btakes \d/i;

/* Do the plan table and the free-tier line say the same thing? 'yes' or 'no',
   else null: a $0 row next to "no free tier" (a trial, a pay-as-you-go plan),
   a limit without a $0 row, a $0 base that bills usage or takes a cut of
   sales, or a self-hosted edition that is free while the hosted one is not. */
export function agreedFreePlan(app) {
  const caps = (app.pricing?.freeTierCaps ?? '').trim();
  if (!caps || !planTable(app).length) return null;
  const zero = planTable(app).some((t) => t.monthly === 0);
  if (SAYS_NO_FREE.test(caps)) return !zero && !/self-host|open-source|community edition/i.test(caps) ? 'no' : null;
  return zero && !NOT_A_FREE_PLAN.test(caps) ? 'yes' : null;
}

// A limit the vendor does not state is an editor's note, not a limit.
const NOT_STATED = /\b(?:not|never|isn't|aren't) (?:\w+ )?(?:published|disclosed|exposed|stated|public|quantified)\b|\bno (?:[\w/-]+,? ){0,6}(?:(?:is |are )?(?:publicly )?(?:published|disclosed)|(?:is |are )(?:publicly )?stated)\b|\bunpublished\b/i;

// The vendor's limits as they follow "has a free plan:". Empty when the vendor
// states none. A limit without a number is left out, but never when the rest
// says "unlimited": that word alone would hide the limit that matters.
export function freeLimits(app) {
  const zero = planTable(app).find((t) => t.monthly === 0);
  let caps = (app.pricing?.freeTierCaps ?? '').trim();
  caps = caps.replace(/^\$0;\s*/, '').replace(/^free plan(?: exists)?(?::| with)\s*/i, '');
  if (zero && caps.toLowerCase().startsWith(`${zero.name.toLowerCase()}: `)) caps = caps.slice(zero.name.length + 2);
  const parts = caps.split(/;\s*/);
  const stated = parts.filter((part) => !NOT_STATED.test(part));
  return (stated.some((part) => /\bunlimited\b/i.test(part)) ? parts : stated)
    .join('; ')
    .replace(/[.;\s]+$/, '');
}

// Names that are a paid edition themselves: "Spotify Premium", "Excalidraw+".
const PAID_EDITION = /(?:\b(?:pro|pro i|premium|plus|gold|nitro|unlimited|essentials|professional)|\+)$/i;
const isPaidEdition = (app, name) =>
  PAID_EDITION.test(name) || planTable(app).some((t) => amount(t) > 0 && t.name.toLowerCase() === name.toLowerCase());

// "The cheapest paid plan is Core at $25 a month." A plan with the product's
// own name is the product: "It costs $14.99 a month."
function cheapest(app, low, name, without, day) {
  const price = `${bothPrices(app, low)}${inBrackets(...bothConditions(app, low), billedIn(app, low), day)}`;
  if (without) return `${without} Subscriptions start at ${bothPrices(app, low)}${inBrackets(...planAndConditions(app, low), billedIn(app, low), day)}.`;
  // "Forms" at Formstack Forms: the first of several plans, no price of the whole.
  if (/^starting price\b/i.test(low.limits ?? '') && pricedPlans(app).length > 1) return ` Paid plans start at ${bothPrices(app, low)}${inBrackets(...planAndConditions(app, low), billedIn(app, low), day)}.`;
  if (!low.name || [name, app.name].some((n) => ` ${n}`.toLowerCase().endsWith(` ${low.name}`.toLowerCase()))) return ` It costs ${price}.`;
  return ` The cheapest paid plan is ${/ plan$/.test(low.name) ? 'the ' : ''}${low.name} at ${price}.`;
}

/* The answer to "Is X free?" on a page whose plan table is missing or too old
   for freeAnswer(): the stored sentence on the free tier, opened with the yes or
   no it stands for, then the paid side. */
const NO_PLAN = /^No (free(?: [a-z]+)? plan)\b/;
const TRIAL_ONLY = /^(?:A )?(\d+-day (?:free )?trial|free (?:trial|audit))\b/i;
const HAS_FREE = /^free\b|\bfree (?:[A-Za-z]+ ){0,2}(?:plan|tier|version|app|account|download)\b|\b(?:plan|app|app with maps) is free\b|\bfree for life\b/i;
export function olderFreeAnswer(app, name = app.name.split(' / ')[0]) {
  const text = app.pricing.freeTier.trim();
  const open = () => {
    if (NO_PLAN.test(text)) return text.replace(NO_PLAN, `No, ${name} has no $1`);
    if (TRIAL_ONLY.test(text)) return `No, ${name} has no free plan, only ${text.replace(TRIAL_ONLY, 'a $1')}`;
    if (/^There is no\b/.test(text)) return text.replace(/^There/, 'No, there');
    if (/\bhas no (?:\w+ )?free\b/.test(text)) return `No. ${text}`;
    if (isPaidEdition(app, name)) return `No, ${name} is a paid plan, but there is also a free one. ${text}`;
    if (/^Free for\b/.test(text)) return text.replace(/^F/, 'Yes, f');
    return HAS_FREE.test(text) ? `Yes. ${text}` : `In part. ${text}`;
  };
  return `${open()} ${paidPlanSentence(app)}`.trim();
}

/* The answer to "Is X free?", or null: an old check, fields that disagree, or
   a product that is gone, replaced or no longer sold. An app whose own name is
   the paid edition ("Spotify Premium") is not free even when its vendor has a
   free plan. `since` is for tests. */
export function freeAnswer(app, { since = FREE_ANSWER_SINCE } = {}) {
  const p = app.pricing ?? {};
  if (isGone(app) || isRepurposed(app) || isClosedToNew(app)) return null;
  if (!(typeof p.tiersCheckedOn === 'string' && p.tiersCheckedOn >= since)) return null;
  const name = p.product ?? app.name.split(' / ')[0];
  const free = agreedFreePlan(app);
  if (!free) return null;
  const low = cheapestPlan(app);
  const once = soldOnce(app);
  const usage = byUse(app);
  const lowDay = low && oldestDay(priceDays(app, low));
  const laterDay = lowDay && lowDay !== p.tiersCheckedOn ? checkedOn(lowDay) : null;
  const from = low && `${bothPrices(app, low)}${inBrackets(...planAndConditions(app, low), billedIn(app, low), laterDay)}`;
  const checked = `Checked ${p.tiersCheckedOn}.`;
  const without = byUseSentence(app) ? ` ${byUseSentence(app)}` : '';
  // A note on a plan this answer does not name belongs to the cost answer only.
  const others = plansOf(app).filter((t) => t !== low && t.name && p.priceNote?.match(new RegExp(`(?:^|[^\\w])${t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w+])`)));
  const note = p.priceNote && others.length === 0 ? ` ${p.priceNote}` : '';
  if (free === 'yes') {
    const zero = planTable(app).find((t) => t.monthly === 0);
    const plan = /free|\(/i.test(zero.name) ? '' : ` (${zero.name})`;
    const paid = once ? ` The paid version ${oncePrice(app).text}.` : usage ? ` Beyond that it ${saleFee(app) ?? 'bills by usage'}.` : low ? `${without} ${without ? 'Subscriptions' : 'Paid plans'} start at ${from}.${note}` : '';
    const limits = freeLimits(app);
    const lead = isPaidEdition(app, name) ? `No, ${name} is a paid plan, but there is also a free one` : `Yes, ${name} has a free plan`;
    // Limits that end with a quoted sentence bring their own full stop.
    return `${lead}${plan}${limits && `: ${limits}`}${/[.!?]["”]$/.test(limits) ? '' : '.'}${paid} ${checked}`;
  }
  const trial = trialText(p.freeTierCaps);
  const paid = once ? ` It ${oncePrice(app).text}.` : usage ? ` It ${saleFee(app) ?? 'bills by usage'}.` : low ? `${cheapest(app, low, name, without, laterDay)}${note}` : '';
  return `No, ${name} has no free plan${trial ? `, only ${trial}` : ''}.${p.freePlanNote ? ` ${p.freePlanNote}` : ''}${paid} ${checked}`;
}

/* An entry with a stored sentence on the free tier and a price: its page leads
   with the price and answers "Is X free?" in the older wording until the plan
   table is checked again. */
export const pricingLed = (app) => {
  const p = app.pricing ?? {};
  return !isGone(app) && !isRepurposed(app) && typeof p.freeTier === 'string' && (app.priceMonthly != null || p.once > 0 || (p.unit === 'one-time' && Boolean(p.tiers?.some((t) => t.once > 0))));
};

/* `pricing.priceNote` where the page prints it: at the end of the answer on the
   cost or on the free plan. Null where neither has room for it. */
export const noteOnPage = (app) => {
  const note = app.pricing?.priceNote;
  return note && [costAnswer(app), freeAnswer(app)].some((text) => text?.includes(note)) ? note : null;
};

/* What the page answers to "Is X free?", from the plan table once it has been
   checked recently and its fields agree. Null leaves the question out. */
export const isItFree = (app, name) => freeAnswer(app) ?? (pricingLed(app) ? olderFreeAnswer(app, name) : null);

/* The same answer as a word: 'yes', 'no', or null when the page gives none or
   says "In part". "No, Spotify Premium is a paid plan, but there is also a free
   one" is a yes: the vendor has a free plan. */
export function freePlanOnPage(app) {
  const said = isItFree(app) ?? '';
  if (/^No, .+ is a paid plan, but there is also a free one\b/.test(said)) return 'yes';
  return said.match(/^(?:Yes|No)\b/)?.[0].toLowerCase() ?? null;
}

/* For an app whose own free plan is on the curated list: the fact with the
   vendor's limits, instead of a card among the alternatives. Null otherwise. */
export function ownFreePlanLine(app, name = app.name.split(' / ')[0]) {
  const pick = ownFreePlanPick(app);
  if (!pick || isGone(app) || isRepurposed(app)) return null;
  const caps = (app.pricing?.freeTierCaps ?? '').trim();
  const known = caps && !/^no\b/i.test(caps) && freeLimits(app) !== '';
  const date = known ? app.pricing.tiersCheckedOn : pick.checkedOn;
  const lead = isPaidEdition(app, name) ? `${name} is a paid plan, but there is also a free one` : `${name} has its own free plan`;
  return `${lead}${known ? `: ${freeLimits(app)}.` : `. ${pickText(pick).replace(/\.?$/, '.')}`}${date ? ` Checked ${date}.` : ''}`;
}

/* The same fact from the free plan's side, for its own page: "It is also the
   free plan of Canva." Null without such an app, or when that product is gone. */
export function ownPlanOf(app) {
  if (!app || isGone(app) || isRepurposed(app)) return null;
  const name = app.name.split(' / ')[0];
  return { lead: isPaidEdition(app, name) ? 'Its paid plan is' : 'It is also the free plan of', name };
}
