/* What an app's plan table says, for sentences on the pages. Read from the
   pricing fields only (tiers, freeTierCaps, plan, unit, priceMonthly), never
   from prose or notes. Every sentence is a fixed pattern; when the fields do
   not carry it, the function returns null and the page leaves it out. */
import { formatUsd as plainUsd, hasLivePrice, isClosedToNew, isGone, isRepurposed, ownFreePlanPick } from './apps.js';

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

/* ---------- plans with a price ---------- */

// Not a plan anyone can simply buy, or not a plan at all: never named as the
// cheapest or the top one.
const RESTRICTED_PLAN =
  /\b(?:student|teacher|education|edu|academic|nonprofit|promotional|new customers|existing customers|legacy|add-?ons?|extra credits?|upgrade)\b/i;

const same = (a, b) => a != null && b != null && Math.abs(a - b) < 0.011;
const planTable = (app) => (Array.isArray(app.pricing?.tiers) ? app.pricing.tiers : []);
const amount = (t) => t.monthly ?? t.annualPerMonth;
// The least a plan can cost a month, on whichever billing: what "cheapest"
// compares, so a plan sold only by the year does not beat a cheaper one.
const least = (t) => Math.min(...[t.monthly, t.annualPerMonth].filter((n) => n > 0));

// Plans with a published price that anyone can buy, cheapest first.
function pricedPlans(app) {
  return planTable(app)
    .filter((t) => amount(t) > 0 && !RESTRICTED_PLAN.test(t.name))
    .sort((a, b) => least(a) - least(b));
}

/* "per user" only where it tells the reader something: the app is priced per
   seat, has no single price, or mixes plans per user with flat ones. A flat
   personal plan stays "$20 a month". */
function perUser(app, t) {
  if (t.per !== 'user') return '';
  const mixed = planTable(app).some((x) => amount(x) > 0 && x.per !== 'user');
  return app.pricing.unit === 'per-seat' || app.priceMonthly == null || mixed ? ' per user' : '';
}

// "$15 per user a month, or $12 a month billed yearly"
function bothPrices(app, t) {
  const seat = perUser(app, t);
  if (t.monthly == null) return `$${formatUsd(t.annualPerMonth)}${seat} a month billed yearly`;
  const yearly = t.annualPerMonth > 0 && t.annualPerMonth < t.monthly ? `, or $${formatUsd(t.annualPerMonth)} a month billed yearly` : '';
  return `$${formatUsd(t.monthly)}${seat} a month${yearly}`;
}

// "Business at $40 per user a month"
const planAt = (app, t, price) => `${t.name} at $${formatUsd(price)}${perUser(app, t)} a month`;

/* The cheapest and the top listed plan, compared on one kind of billing: all
   on monthly prices when every plan has one, else the kind that covers more
   plans, and the text says which. Null with fewer than two different prices. */
function priceRange(app) {
  const plans = pricedPlans(app);
  const on = (field) => plans.filter((t) => t[field] > 0).sort((a, b) => a[field] - b[field]);
  const [monthly, yearly] = [on('monthly'), on('annualPerMonth')];
  const byMonth = monthly.length >= yearly.length;
  const [list, field] = byMonth ? [monthly, 'monthly'] : [yearly, 'annualPerMonth'];
  if (list.length < 2) return null;
  const low = list[0];
  const top = list.find((t) => same(t[field], list.at(-1)[field]));
  if (same(low[field], top[field])) return null;
  const kind = !byMonth ? 'yearly' : monthly.length < plans.length ? 'monthly' : null;
  const from = perUser(app, low) === perUser(app, top) ? `${low.name} at $${formatUsd(low[field])}` : planAt(app, low, low[field]);
  return {
    text: `Listed prices${kind ? ` with ${kind} billing` : ''} run from ${from} to ${planAt(app, top, top[field])}.`,
    top: `The top listed price is ${planAt(app, top, top[field])}${kind ? ` billed ${kind}` : ''}.`,
  };
}

/* ---------- the app's own price ---------- */

// Prices the vendor lists in another currency are ours, converted.
const OTHER_CURRENCY = /[£€]|\b(?:GBP|EUR|AUD|CAD|INR|CHF|SEK|JPY|BRL)\b/;
// Stand-ins the data uses when the vendor's plan has no name.
const UNNAMED_PLAN = /^(?:typical )?paid plan$/i;

// "monthly, billed annually", "annual-equivalent per user", "annual
// subscription"; not "monthly; annual option is ...".
const BILLED_YEARLY = /^[^;]*\b(?:annual|annually|yearly)\b/i;

/* The app's one headline price (priceMonthly) with the plan it belongs to.
   The plan table adds the plan's name, the yearly-billing price and the newer
   check date; the headline is sometimes the yearly-billing price itself. */
function headline(app) {
  if (!hasLivePrice(app)) return null;
  const p = app.pricing ?? {};
  const price = app.priceMonthly;
  const plan = p.plan && !UNNAMED_PLAN.test(p.plan) ? p.plan : null;
  const pick = (field) => {
    const hits = planTable(app).filter((t) => same(t[field], price) && !RESTRICTED_PLAN.test(t.name));
    const named = plan && hits.find((t) => plan.toLowerCase().includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(plan.toLowerCase()));
    return named || hits[0];
  };
  const monthly = pick('monthly');
  const tier = monthly ?? pick('annualPerMonth');
  if (tier) {
    const short = `$${formatUsd(price)}${perUser(app, tier)} a month${monthly ? '' : ' billed yearly'}`;
    const text = monthly ? bothPrices(app, tier) : tier.monthly != null ? `${short}, or $${formatUsd(tier.monthly)} billed monthly` : short;
    return { text, short, plan: tier.name, checked: p.tiersCheckedOn ?? p.checkedOn };
  }
  const seat = p.unit === 'per-seat' ? ' per user' : '';
  const text =
    p.unit === 'one-time'
      ? `$${formatUsd(price)} as a one-time purchase`
      : `$${formatUsd(price)}${seat} a month${BILLED_YEARLY.test(p.basis ?? '') ? ' billed yearly' : ''}`;
  return { text, short: text, plan, checked: p.checkedOn };
}

const inBrackets = (...parts) => {
  const kept = parts.filter(Boolean);
  return kept.length ? ` (${kept.join(', ')})` : '';
};
const checkedOn = (date) => (date ? `checked ${date}` : null);
const about = (app) => (OTHER_CURRENCY.test(app.pricing?.native ?? '') ? 'about ' : '');

/* One sentence with the price, for the top of the app page and as the start of
   the cost answer. Null when there is no figure to give, and for a product
   that is gone or was replaced (the page has its own wording for those). */
export function priceSentence(app) {
  if (isGone(app) || isRepurposed(app)) return null;
  const p = app.pricing ?? {};
  const head = headline(app);
  if (head) {
    const who = isClosedToNew(app) ? ' existing customers' : '';
    return `${app.name} costs${who} ${about(app)}${head.text}${inBrackets(head.plan, checkedOn(head.checked))}.`;
  }
  if (p.unit === 'one-time') {
    return `${app.name} is sold as a one-time purchase${inBrackets(p.plan, checkedOn(p.tiersCheckedOn ?? p.checkedOn))}.`;
  }
  const plans = pricedPlans(app);
  if (!plans.length) return null;
  const from = inBrackets(plans[0].name, checkedOn(p.tiersCheckedOn));
  return plans.length === 1
    ? `${app.name} has one paid plan with a listed price, at ${bothPrices(app, plans[0])}${from}.`
    : `${app.name} has paid plans from ${bothPrices(app, plans[0])}${from}.`;
}

/* "How much does X cost?" for an app that is still sold: the price sentence,
   then the lowest and the top listed plan. */
export function costAnswer(app) {
  const p = app.pricing ?? {};
  const first = priceSentence(app);
  // Sold in other currencies only: no figure, and no claim that it depends on usage.
  if (!first && (p.currency ?? 'USD') !== 'USD') return `${app.name} has no US dollar price today.`;
  if (!first) return `${app.name}'s pricing is usage-based or varies by plan.`;
  const out = [first];
  const range = isClosedToNew(app) ? null : priceRange(app);
  if (app.priceMonthly != null) {
    if (range) out.push(range.text);
  } else if (p.unit === 'one-time') {
    const [low] = pricedPlans(app);
    if (low) out.push(`Its listed subscriptions start at ${bothPrices(app, low)} (${low.name}).`);
  } else if (range) {
    out.push(range.top);
  }
  if (p.unit === 'usage') out.push('What you pay also depends on usage.');
  return out.join(' ');
}

/* The price as the end of "X itself ...", for a sentence on another subject:
   " costs $15 per user a month", " has paid plans from $39 a month", ", once
   $24 a month, is no longer available". Empty when there is nothing to say. */
export function priceClause(app) {
  // Without a past price there is nothing to add to the page's own line on how
  // the product ended (one retired in the US only is still sold elsewhere).
  if (isGone(app)) return app.priceMonthly != null ? `, once $${formatUsd(app.priceMonthly)} a month, is no longer available` : '';
  if (isRepurposed(app)) return app.priceMonthly != null ? ` was last seen at $${formatUsd(app.priceMonthly)} a month` : '';
  const head = headline(app);
  if (head) return ` costs${isClosedToNew(app) ? ' existing customers' : ''} ${about(app)}${head.short}`;
  if (app.pricing?.unit === 'one-time') return ' is sold as a one-time purchase';
  const [low] = pricedPlans(app);
  if (!low) return '';
  return ` has paid plans from $${formatUsd(least(low))}${perUser(app, low)} a month${same(least(low), low.monthly) ? '' : ' billed yearly'}`;
}

/* ---------- "Is X free?" ---------- */

// Plan tables checked before this day are too old to state a free plan and
// its limits as a fact.
export const FREE_ANSWER_SINCE = '2026-12-01';

// "14-day trial", "up to 30-day free trial", "a one-week trial".
function trialText(caps) {
  if (/\bno (?:free tier or )?(?:free )?trial\b/i.test(caps)) return null;
  const m = caps.match(/\b(up to )?(\d+|one|two)-(day|week|month) (?:[A-Za-z-]+ ){0,2}trial\b/i);
  if (m) {
    const [, upTo, n, unit] = m;
    if (upTo) return `a free trial of up to ${n} ${unit}s`;
    return `${/^(?:8|11|18|8\d)$/.test(n) ? 'an' : 'a'} ${n}-${unit.toLowerCase()} trial`;
  }
  return /(?:^|; ?)(?:a )?free trial\b/i.test(caps) ? 'a free trial' : null;
}

const NOT_A_FREE_PLAN = /^no\b|\bno (?:[a-z-]+ ){0,2}free (?:tier|plan)\b|^\$0(?!;)|\$0 base plan|\btakes \d/i;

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

// The vendor's limits as they follow "has a free plan:".
export function freeLimits(app) {
  const zero = planTable(app).find((t) => t.monthly === 0);
  let caps = (app.pricing?.freeTierCaps ?? '').trim();
  caps = caps.replace(/^\$0;\s*/, '').replace(/^free plan(?: exists)?(?::| with)\s*/i, '');
  if (zero && caps.toLowerCase().startsWith(`${zero.name.toLowerCase()}: `)) caps = caps.slice(zero.name.length + 2);
  return caps.replace(/[.;\s]+$/, '');
}

// Names that are a paid edition themselves: "Spotify Premium", "Excalidraw+".
const PAID_EDITION = /(?:\b(?:pro|pro i|premium|plus|gold|nitro|unlimited|essentials|professional)|\+)$/i;
const isPaidEdition = (app, name) =>
  PAID_EDITION.test(name) || planTable(app).some((t) => amount(t) > 0 && t.name.toLowerCase() === name.toLowerCase());

/* The answer to "Is X free?", or null: an old check, fields that disagree, or
   a product that is gone, replaced or no longer sold. An app whose own name is
   the paid edition ("Spotify Premium") is not free even when its vendor has a
   free plan. `since` is for tests. */
export function freeAnswer(app, { since = FREE_ANSWER_SINCE } = {}) {
  const p = app.pricing ?? {};
  if (isGone(app) || isRepurposed(app) || isClosedToNew(app)) return null;
  if (!(typeof p.tiersCheckedOn === 'string' && p.tiersCheckedOn >= since)) return null;
  const name = app.name.split(' / ')[0];
  const free = agreedFreePlan(app);
  if (!free) return null;
  const [low] = pricedPlans(app);
  const once = p.unit === 'one-time' && app.priceMonthly == null;
  const checked = `Checked ${p.tiersCheckedOn}.`;
  if (free === 'yes') {
    const zero = planTable(app).find((t) => t.monthly === 0);
    const plan = /free|\(/i.test(zero.name) ? '' : ` (${zero.name})`;
    const paid = once ? ' The paid version is a one-time purchase.' : low ? ` Paid plans start at ${bothPrices(app, low)} (${low.name}).` : '';
    const lead = isPaidEdition(app, name) ? `No, ${name} is a paid plan, but there is also a free one` : `Yes, ${name} has a free plan`;
    return `${lead}${plan}: ${freeLimits(app)}.${paid} ${checked}`;
  }
  const trial = trialText(p.freeTierCaps);
  const paid = once ? ' It is sold as a one-time purchase.' : low ? ` The cheapest paid plan is ${low.name} at ${bothPrices(app, low)}.` : '';
  return `No, ${name} has no free plan${trial ? `, only ${trial}` : ''}.${paid} ${checked}`;
}

/* For an app whose own free plan is on the curated list: the fact with the
   vendor's limits, instead of a card among the alternatives. Null otherwise. */
export function ownFreePlanLine(app, name = app.name.split(' / ')[0]) {
  const pick = ownFreePlanPick(app);
  if (!pick || isGone(app) || isRepurposed(app)) return null;
  const caps = (app.pricing?.freeTierCaps ?? '').trim();
  const known = caps && !/^no\b/i.test(caps);
  const date = known ? app.pricing.tiersCheckedOn : pick.checkedOn;
  const lead = isPaidEdition(app, name) ? `${name} is a paid plan, but there is also a free one` : `${name} has its own free plan`;
  return `${lead}${known ? `: ${freeLimits(app)}.` : `. ${pick.desc.replace(/\.?$/, '.')}`}${date ? ` Checked ${date}.` : ''}`;
}
