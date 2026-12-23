/* Per-entry schema check for one app object: shape, vocabularies, and the
   fields the pages actually read. scripts/validate-apps.mjs runs this over
   every file in data/apps (CI), and the submission pipeline runs it over
   AI-drafted entries before a PR is opened — one set of rules, two callers. */
import { ALTERNATIVES_PAGE_MIN, CATEGORIES, MOAT_TAGS, VERDICTS, isLicenseOnly, licenseKind, limitedLicense } from './apps.js';
import { freeLimitsProblems } from './free-limits.js';
import { PATH_REDIRECTS } from './path-redirects.js';
import { CONVERTED_CURRENCIES } from './plan-facts.js';
import { newNameFor } from './renamed-picks.js';

const UNITS = ['flat', 'per-seat', 'usage', 'one-time', 'custom'];
// Remarks about how a price page was read. Readers need the plan, not our notes.
export const READING_NOTES = /\b(?:(?:not|be|cleanly|publicly) exposed|exposed (?:in|on|by) |(?:not|never) exposes?|exposes no|publicly rendered|crawled (?:text|page|official)|crawlable|in the crawl|parsed page|rendered page|did not render|placeholders?|not be (?:verified|read|stated)|not (?:independently |yet )?(?:verified|verifiable|confirmed|inferred)|not reliably|not safely|at verification|(?:documents?|page|pages|card) checked|(?:tier|plan|caps|allowance|commitment|only) verified|JavaScript-only|(?:live|official|accessible) (?:\w+ ){0,2}pages?|first-party (?:copy|pages?)|numeric(?:ally)?|(?:figure|description) on file|internally (?:inconsistent|contradictory)|requires review|recheck(?:ed)?)\b/i;
const ALT_TYPES = ['open-source', 'free'];
const ALT_PLATFORMS = ['web', 'macos', 'windows', 'linux', 'ios', 'android', 'self-hosted', 'cli', 'browser-extension'];
const ALT_SELF_HOST = ['hosted', 'one-click', 'docker', 'ops'];
// Public code under these terms is not open source: such an entry is "free".
const LIMITED_LICENSE = /LicenseRef|Commons Clause|^(?:FSL|BUSL|SSPL|Elastic|PolyForm)|\b(?:Community|Open WebUI) License\b/i;
// ... and a tool whose licence is open is not "free". The free plan of a hosted
// service has the licence of the service (proprietary-free), whatever its code
// is under; `desc` names that. Recordings in the public domain are not code.
const OPEN_LICENSE = /\b(?:MIT|Apache-2\.0|[AL]?GPL(?:-\d|\b)|MPL-|BSD-|EPL-|EUPL-|OSL-|ISC|Unlicense|WTFPL|CC0)/;
const FACT_RUNS = ['local', 'cloud', 'both', 'self-hosted'];
const FACT_HOSTED = ['free', 'paid', 'trial', 'none'];
const TIER_PER = ['user', 'workspace', 'flat'];
// Rows of a plan table that are not plans by themselves (lib/plan-facts.js).
export const TIER_KINDS = ['add-on', 'usage', 'term', 'volume', 'restricted', 'plan'];

/* A row whose text gives a minimum number of seats must carry it as `minSeats`,
   or the pages would offer the price to a single buyer. `minSeats: null` says
   the text means something else. */
const NUMBER = '(\\d[\\d,]*)';
const BUYERS = '(?:paid |billable |enrolled |recorder |connected |social |linkedin )*(?:seats?|users?|members?|licen[cs]es?|hosts?|makers?|accounts?|profiles?)\\b';
const SAYS_MINIMUM = new RegExp(
  `\\b(?:minimum(?: of)?|at least|starts at) ${NUMBER} ${BUYERS}|${NUMBER}[- ](?:seat|user|member|host|maker) min|(?:^|; )${NUMBER}\\+ (?:paid )?(?:users|seats)\\b|(?:^|; |: )from ${NUMBER} ${BUYERS}|(?:^|; )${NUMBER} to \\d[\\d,]* ${BUYERS}`,
  'i',
);
export function saidMinimum(t) {
  const m = `${t.limits ?? ''}; ${t.notes ?? ''}`.match(SAYS_MINIMUM);
  const n = m ? Number(m.slice(1).find(Boolean).replace(/,/g, '')) : 0;
  return n > 1 ? n : null;
}

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
// The slug is the one field that becomes URLs, file paths (/icons/<slug>.png)
// and DOM attributes, so it gets a format allowlist rather than a character
// blocklist: quotes and event-handler attributes need no angle brackets.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isSlug = (v) => isStr(v) && SLUG_RE.test(v);
const isStrArray = (v) => Array.isArray(v) && v.every((x) => isStr(x));

export { SLUG_RE };

export const COMPETITORS_MAX = 10;
export const STATUS_NOTE_MAX = 200;
export const PAGE_NOTE_MAX = 300;

// statusNote and pageNote: one line of text, the day it was read and its source.
function noteErrors(n, field, max, source) {
  if (typeof n !== 'object' || Array.isArray(n)) return [`${field} must be an object { text, date, url } or null`];
  const out = [];
  if (!isStr(n.text) || n.text !== n.text.trim() || /[\r\n]/.test(n.text) || n.text.length > max || !n.text.endsWith('.')) {
    out.push(`${field}.text must be one line of at most ${max} characters ending with a full stop`);
  }
  if (!isDay(n.date)) out.push(`${field}.date must be a real day, "YYYY-MM-DD"`);
  if (!isHttpsUrl(n.url)) out.push(`${field}.url must be ${source}, an https URL`);
  for (const k of Object.keys(n)) if (!['text', 'date', 'url'].includes(k)) out.push(`${field} has an unknown key "${k}"`);
  return out;
}

/* Does a text say the product is no longer sold to new customers? An entry
   that says so must carry the flag the paid lists go by (salesEndedOn, or
   discontinued), or it would still be offered as a paid alternative. */
const SALES_ENDED =
  /\b(?:closed to new|no longer sold|(?:no longer|not) (?:sold|offered|available) to new|stopped selling|end of sale|sales (?:have )?ended|existing customers only)\b|\bno new (?:[a-z]+ )?(?:customers|sign-?ups|stores|plans)\b/i;
export const saysSalesEnded = (text) => typeof text === 'string' && SALES_ENDED.test(text);

const isDay = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};
const isHttpsUrl = (v) => isStr(v) && /^https:\/\/\S+$/.test(v) && URL.canParse(v);

/* Checks that need the whole directory: every competitorSlugs entry must be
   an app in it. `apps` = every entry. Returns "<slug>: problem" strings. */
export function validateDirectory(apps) {
  const slugs = new Set(apps.map((a) => a?.slug));
  const problems = [];
  for (const app of apps) {
    for (const s of Array.isArray(app?.competitorSlugs) ? app.competitorSlugs : []) {
      if (!slugs.has(s)) problems.push(`${app.slug}: competitorSlugs entry "${s}" is not an app in the directory`);
    }
  }
  return problems;
}

// Every key every entry carries today. A missing one is a PR that copied an old
// template; the pages read all of them.
const REQUIRED = {
  slug: isSlug,
  name: isStr,
  domain: isStr,
  category: isStr,
  subcategory: (v) => v === null || typeof v === 'string',
  tagline: isStr,
  priceMonthly: (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0),
  pricing: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  verdict: isStr,
  verdictConfidence: isStr,
  verdictSummary: isStr,
  coreLoopDIY: (v) => v === null || typeof v === 'string',
  diyTimeEstimate: (v) => v === null || typeof v === 'string',
  requirements: isStrArray,
  whatYouLose: isStrArray,
  moatTags: (v) => Array.isArray(v),
  moatNotes: (v) => v === null || typeof v === 'string',
  whyPeopleStillPay: (v) => v === null || typeof v === 'string',
  priorArt: (v) => Array.isArray(v),
  alternatives: (v) => Array.isArray(v),
  rejectedAlternatives: (v) => Array.isArray(v),
  pagePriority: (v) => typeof v === 'number' && v >= 1 && v <= 5,
  verifiedOneShot: (v) => typeof v === 'boolean',
  notes: (v) => v === null || typeof v === 'string',
  prompt: isStr,
  promptCurated: (v) => typeof v === 'boolean',
};

// Returns a list of problem strings; empty means the entry passes.
// "Coming soon and not purchasable when checked." and "regular price $399": the
// price of the row is then one that nobody can have yet, or not for long.
const NOT_ON_SALE = /\bcoming soon\b|\bnot (?:yet )?(?:purchasable|on sale)\b/i;
const IS_AN_OFFER = /(?:, |licen[cs]e, )regular price \$|\bdiscount from a \$|\bcampaign(?:\/\w+)? checkout\b|\bstrikes through\b|%-off price is\b|\bcurrent purchase price\b/i;
// "regular price $259" on a row that costs $259 is the usual price, no offer.
const isAnOffer = (t) => IS_AN_OFFER.test(t.notes ?? '') && ![t.monthly, t.annualPerMonth, t.once].includes(Number(t.notes.match(/regular price \$([\d.,]*\d)/i)?.[1].replace(/,/g, '')));
// "The code is open under MIT", "the plugin is open source"; not "deliberately not open source".
const SAYS_OPEN_CODE = /(?<!\bnot |\bthan )\bopen[- ]source\b|\b(?:is|are) open under\b|\bcode is (?:open|public)\b/i;
function openCodeErrors(o, more = []) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['must be an object'];
  const out = Object.keys(o).filter((k) => !['license', 'part', 'closed', ...more].includes(k)).map((k) => `has an unknown key "${k}"`);
  for (const k of ['license', 'part', 'closed']) if (o[k] !== undefined && !(isStr(o[k]) && o[k].length <= 70 && !/[.;]$/.test(o[k]))) out.push(`.${k} must be a few words`);
  if (o.closed !== undefined && o.part === undefined) out.push('.closed needs part: what is open');
  if (o.part === undefined && !isStr(o.license)) out.push('needs a license, or the part that is open');
  if (isStr(o.license) && licenseKind(o.license) === 'closed') out.push('.license must be the license of the public code');
  return out;
}

export function validateApp(app) {
  const problems = [];
  const bad = (msg) => problems.push(msg);

  if (!app || typeof app !== 'object' || Array.isArray(app)) {
    return ['entry must be a JSON object'];
  }

  // Defense in depth against markup injection: app JSON is rendered into pages,
  // including a JSON-LD <script> block, so no string field may carry the angle
  // brackets that could break out of a tag. Reject "<" and ">" anywhere.
  // `prompt` is exempt: the copy-paste prompts legitimately contain "<"/">"
  // (comparisons, code) and are only ever rendered as escaped text, never into
  // a <script>/JSON-LD block.
  const scanAngles = (val, keyPath) => {
    if (typeof val === 'string') {
      if (val.includes('<') || val.includes('>')) bad(`"${keyPath}" contains "<" or ">" (not allowed in app content)`);
    } else if (Array.isArray(val)) {
      val.forEach((v, i) => scanAngles(v, `${keyPath}[${i}]`));
    } else if (val && typeof val === 'object') {
      for (const [k, v] of Object.entries(val)) {
        if (k === 'prompt') continue;
        scanAngles(v, keyPath ? `${keyPath}.${k}` : k);
      }
    }
  };
  scanAngles(app, '');

  for (const [key, ok] of Object.entries(REQUIRED)) {
    if (!(key in app)) bad(`missing "${key}"`);
    else if (!ok(app[key])) bad(`"${key}" has the wrong type or value`);
  }

  if (!(app.verdict in VERDICTS)) {
    bad(`verdict "${app.verdict}" is not one of ${Object.keys(VERDICTS).join(' | ')}`);
  }
  if (!(app.category in CATEGORIES)) {
    bad(`category "${app.category}" is not a key in src/lib/apps.js CATEGORIES`);
  }

  if (Array.isArray(app.moatTags)) {
    if (app.moatTags.length < 1 || app.moatTags.length > 3) {
      bad(`moatTags needs 1–3 tags, found ${app.moatTags.length}`);
    }
    for (const tag of app.moatTags) {
      if (!(tag in MOAT_TAGS)) bad(`moatTags: "${tag}" is not a known moat tag`);
    }
    if (new Set(app.moatTags).size !== app.moatTags.length) bad('moatTags has duplicates');
  }

  if (app.pricing && typeof app.pricing === 'object') {
    if (!UNITS.includes(app.pricing.unit)) {
      bad(`pricing.unit "${app.pricing.unit}" is not one of ${UNITS.join(' | ')}`);
    }
    // Optional: one plain sentence about the free tier (or its absence). When
    // present the page leads with pricing in <title>/meta, so it must be real.
    if (app.pricing.freeTier !== undefined && app.pricing.freeTier !== null && !isStr(app.pricing.freeTier)) {
      bad('pricing.freeTier must be a non-empty string or null');
    }

    // Optional researched tier block: all tiers with numeric caps and billing
    // facts. The fields travel together: a tiers array without the caps and
    // billing lines renders a half-empty pricing section.
    const p = app.pricing;
    // Printed texts state facts about the plan, never how we read the page.
    for (const [where, text] of [
      ['basis', p.basis], ['billingTerms', p.billingTerms], ['hiddenCosts', p.hiddenCosts], ['freeTierCaps', p.freeTierCaps],
      ...(Array.isArray(p.tiers) ? p.tiers.map((t, i) => [`tiers[${i}].limits`, t?.limits]) : []),
    ]) {
      const hit = isStr(text) && text.match(READING_NOTES);
      if (hit) bad(`pricing.${where} says "${hit[0]}"; state the fact a reader needs, or leave the part out`);
    }

    // Optional: the currency the vendor bills in when our dollar prices are
    // conversions, and the price of a product without a table bought once.
    if (p.convertedFrom !== undefined && !CONVERTED_CURRENCIES.includes(p.convertedFrom)) {
      bad(`pricing.convertedFrom must be ${CONVERTED_CURRENCIES.join(' | ')}`);
    }
    if (p.chargedLocally !== undefined && !(p.chargedLocally === true && p.convertedFrom)) {
      bad('pricing.chargedLocally must be true, next to convertedFrom: the currency of the price list');
    }
    if (p.once !== undefined && !(typeof p.once === 'number' && Number.isFinite(p.once) && p.once > 0 && p.unit === 'one-time')) {
      bad('pricing.once must be a number above 0, on an app with unit "one-time"');
    }
    if (p.passDays !== undefined && !(Number.isInteger(p.passDays) && p.passDays > 0 && p.once > 0)) {
      bad('pricing.passDays must be a whole number of days, next to pricing.once');
    }
    // Optional: the product a plan table covers when the app is a suite, and
    // one sentence each on a free plan elsewhere in it and on a price rule the
    // table cannot show. Printed as they stand.
    if (p.product !== undefined && !(isStr(p.product) && p.product.length <= 60)) bad('pricing.product must be a name of at most 60 characters');
    for (const key of ['freePlanNote', 'priceNote']) {
      if (p[key] !== undefined && !(isStr(p[key]) && p[key].length <= STATUS_NOTE_MAX && p[key] === p[key].trim() && p[key].endsWith('.'))) {
        bad(`pricing.${key} must be one sentence of at most ${STATUS_NOTE_MAX} characters ending with a full stop`);
      }
    }
    if (p.tiers !== undefined) {
      const strOrNull = (v) => v === null || isStr(v);
      const priceOrNull = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
      const httpUrl = (v) => isStr(v) && /^https?:\/\//.test(v);
      if (!Array.isArray(p.tiers) || p.tiers.length < 1) bad('pricing.tiers must be a non-empty array');
      else p.tiers.forEach((t, i) => {
        const w = `pricing.tiers[${i}]`;
        if (!t || typeof t !== 'object' || Array.isArray(t)) return bad(`${w} must be an object`);
        if (!isStr(t.name)) bad(`${w}.name is required`);
        if (!priceOrNull(t.monthly)) bad(`${w}.monthly must be a number or null`);
        if (!priceOrNull(t.annualPerMonth)) bad(`${w}.annualPerMonth must be a number or null`);
        if (!TIER_PER.includes(t.per)) bad(`${w}.per must be ${TIER_PER.join(' | ')}`);
        if (!strOrNull(t.limits)) bad(`${w}.limits must be a string or null`);
        if (!strOrNull(t.notes)) bad(`${w}.notes must be a string or null`);
        // Optional: what a row is when it is not a plan by itself, its price
        // when it is bought once, a unit of its own, the vendor's currency.
        if (t.kind !== undefined && !TIER_KINDS.includes(t.kind)) bad(`${w}.kind must be ${TIER_KINDS.join(' | ')}`);
        // null: a licence that costs less than the others, without a price we could confirm
        if (t.once !== undefined && t.once !== null) {
          if (!(typeof t.once === 'number' && Number.isFinite(t.once) && t.once > 0)) bad(`${w}.once must be a number above 0`);
          if (t.monthly || t.annualPerMonth) bad(`${w}: a price paid once and a monthly price belong in two rows`);
        }
        const priced = t.monthly > 0 || t.annualPerMonth > 0 || t.once > 0;
        if (t.minSeats !== undefined && t.minSeats !== null && !(Number.isInteger(t.minSeats) && t.minSeats > 1)) bad(`${w}.minSeats must be a whole number above 1, or null`);
        if (priced && t.kind === undefined && t.minSeats === undefined && saidMinimum(t)) {
          bad(`${w}: the text gives a minimum of ${saidMinimum(t)} seats: set minSeats (null when it means something else)`);
        }
        if (t.promo !== undefined && !(isStr(t.promo) && t.promo.length <= 60 && !/[().]$/.test(t.promo))) bad(`${w}.promo must be a few words ("first-year price")`);
        if (t.condition !== undefined && !(isStr(t.condition) && t.condition.length <= 60 && !/[().]$/.test(t.condition))) bad(`${w}.condition must be a few words ("can renew at a higher price")`);
        // What our own note says about a price has to be on the row: only that is printed.
        if (priced && t.kind === undefined && NOT_ON_SALE.test(t.notes ?? '')) bad(`${w}: the note says it is not on sale yet: set kind "restricted"`);
        if (priced && t.kind === undefined && !t.promo && !t.condition && isAnOffer(t)) bad(`${w}: the note says the price is an offer: set promo`);
        // A yearly plan sold in steps of team size has one price for the step, none per user.
        if (t.yearlyTotal !== undefined) {
          const y = t.yearlyTotal;
          if (!y || typeof y !== 'object' || Object.keys(y).join() !== 'price,upTo' || !(y.price > 0) || !(Number.isInteger(y.upTo) && y.upTo > 1)) bad(`${w}.yearlyTotal must be { "price", "upTo" }: a year's price and the users it covers`);
          else if (!(t.monthly > 0) || t.annualPerMonth !== null || t.per !== 'user') bad(`${w}.yearlyTotal is for a plan sold per user by the month, with annualPerMonth null`);
        }
        // Seats sold in steps: the team sizes there are.
        if (t.seatSteps !== undefined) {
          const l = t.seatSteps;
          if (!Array.isArray(l) || l.length < 2 || l.some((n, i) => !Number.isInteger(n) || n <= (l[i - 1] ?? 0))) bad(`${w}.seatSteps must be a rising list of team sizes`);
          else if (t.per !== 'user' || l[0] !== (t.minSeats ?? 1)) bad(`${w}.seatSteps is for a price per user, and starts at minSeats`);
        }
        // How many people a price for the whole account covers, and what one more costs a month.
        if (t.seats !== undefined) {
          const s = t.seats;
          const count = (v) => Number.isInteger(v) && v > 0;
          if (!s || typeof s !== 'object' || Object.keys(s).some((k) => !['included', 'extra', 'max'].includes(k)) || !(s.included === 'unlimited' || count(s.included)) || (s.extra !== undefined && !(s.extra > 0)) || (s.max !== undefined && !(count(s.max) && s.max >= s.included))) {
            bad(`${w}.seats must be { "included": people or "unlimited", "extra": price a month, "max": people }`);
          } else if (t.per === 'user') bad(`${w}.seats is for a price per account; this one is per user`);
        }
        if (t.yearlyPromo !== undefined && !(t.yearlyPromo === true && t.monthly > 0)) bad(`${w}.yearlyPromo must be true, on a row with a monthly price`);
        // The prices of this row that were read on `pricing.tiersPricesUpdatedOn`.
        if (t.updatedPrices !== undefined) {
          const u = t.updatedPrices;
          if (!Array.isArray(u) || u.length < 1 || new Set(u).size !== u.length || !u.every((k) => ['monthly', 'annualPerMonth', 'once'].includes(k) && typeof t[k] === 'number')) bad(`${w}.updatedPrices must list prices this row has: "monthly", "annualPerMonth", "once"`);
          if (p.tiersPricesUpdatedOn === undefined) bad(`${w}.updatedPrices needs pricing.tiersPricesUpdatedOn`);
        }
        if (t.unit !== undefined && t.unit !== null && !(isStr(t.unit) && t.unit.length <= 30)) bad(`${w}.unit must be a short string ("LinkedIn account") or null for a flat price`);
        // Optional: what a row without a monthly price costs by use, as it reads after "costs".
        if (t.rate !== undefined) {
          if (!(isStr(t.rate) && /^\$\d/.test(t.rate) && t.rate.length <= 90 && !/[.;]$/.test(t.rate))) bad(`${w}.rate must start with the price ("$10 per hour of audio")`);
          if (t.monthly > 0 || t.annualPerMonth > 0 || t.once > 0) bad(`${w}.rate is for a row without a monthly, yearly or one-time price`);
        }
        if (t.convertedFrom !== undefined && !CONVERTED_CURRENCIES.includes(t.convertedFrom)) bad(`${w}.convertedFrom must be ${CONVERTED_CURRENCIES.join(' | ')}`);
        if (t.vendorPrice !== undefined) {
          const v = t.vendorPrice;
          const amount = (n) => n === null || (typeof n === 'number' && Number.isFinite(n) && n >= 0);
          if (!v || typeof v !== 'object' || Object.keys(v).sort().join() !== 'annualPerMonth,monthly' || !amount(v.monthly) || !amount(v.annualPerMonth)) bad(`${w}.vendorPrice must be { monthly, annualPerMonth } in the vendor's currency`);
          if (!(t.convertedFrom ?? p.convertedFrom)) bad(`${w}.vendorPrice needs convertedFrom, the currency it is in`);
        }
      });
      // The headline is the monthly price when the plan is sold by the month.
      if (typeof app.priceMonthly === 'number' && Array.isArray(p.tiers)) {
        const same = (v) => typeof v === 'number' && Math.abs(v - app.priceMonthly) < 0.02;
        const row = p.tiers.find((t) => same(t?.annualPerMonth) && t.monthly > app.priceMonthly + 0.02);
        if (row && !p.tiers.some((t) => same(t?.monthly))) {
          bad(`priceMonthly is the yearly-billed rate of "${row.name}"; use its monthly price, ${row.monthly}`);
        }
      }
      // The headline names a plan. When that plan is in the table, one of its rows
      // carries the headline price: "Starter" also finds "Starter, 50,000 hits".
      if (typeof app.priceMonthly === 'number' && Array.isArray(p.tiers) && isStr(p.plan)) {
        const plan = p.plan.trim().toLowerCase();
        const rows = p.tiers.filter((t) => {
          const name = String(t?.name ?? '').trim().toLowerCase();
          return name === plan || (name.startsWith(plan) && /^\s*[,(:/–-]/.test(name.slice(plan.length)));
        });
        const same = (v) => typeof v === 'number' && Math.abs(v - app.priceMonthly) < 0.02;
        if (rows.length && !rows.some((t) => same(t.monthly) || same(t.annualPerMonth))) {
          bad(`priceMonthly is named "${p.plan}", but no row of that plan in pricing.tiers has that price`);
        }
      }
      if (!isStr(p.freeTierCaps)) bad('pricing.freeTierCaps is required alongside pricing.tiers');
      if (!isStr(p.billingTerms)) bad('pricing.billingTerms is required alongside pricing.tiers');
      if (!Array.isArray(p.priceChanges)) bad('pricing.priceChanges must be an array (empty when unsourceable)');
      else p.priceChanges.forEach((c, i) => {
        if (!c || !isStr(c.what) || typeof c.toUsd !== 'number' || !/^\d{4}-\d{2}$/.test(c.when ?? '') || !httpUrl(c.source)) {
          bad(`pricing.priceChanges[${i}] needs what, toUsd, when "YYYY-MM", source URL`);
        }
      });
      if (p.hiddenCosts !== null && !isStr(p.hiddenCosts)) bad('pricing.hiddenCosts must be a string or null');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.tiersCheckedOn ?? '')) bad('pricing.tiersCheckedOn must be "YYYY-MM-DD"');
      // Prices read after the rest of the table: the day of the newest one here,
      // and on each row the prices it stands for. The page prints both days.
      if (p.tiersPricesUpdatedOn !== undefined) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(p.tiersPricesUpdatedOn ?? '')) bad('pricing.tiersPricesUpdatedOn must be "YYYY-MM-DD", or left out');
        else if (!(p.tiersPricesUpdatedOn > p.tiersCheckedOn)) bad('pricing.tiersPricesUpdatedOn must be later than tiersCheckedOn; leave it out when the whole table was read');
        if (Array.isArray(p.tiers) && !p.tiers.some((t) => t?.updatedPrices)) bad('pricing.tiersPricesUpdatedOn needs a row with updatedPrices');
      }
      if (!Array.isArray(p.tiersSources) || p.tiersSources.length < 1 || !p.tiersSources.every(httpUrl)) {
        bad('pricing.tiersSources must be a non-empty array of URLs');
      }
    }
    // Optional: the free plan's limits as numbers, for the comparison tables.
    freeLimitsProblems(app).forEach(bad);
  }

  // Optional death notice: a sentence fragment that reads as "{name} {discontinued}."
  // ("shut down on September 24, 2025"). The page renders a post-mortem banner
  // and stops claiming a live price when it is present.
  if (app.discontinued !== undefined && app.discontinued !== null && !isStr(app.discontinued)) {
    bad('discontinued must be a non-empty string or null');
  }

  // Optional: a product that is alive but changing (renamed, closing, no longer
  // sold). `text` is one or two plain sentences, printed near the top of the
  // app's pages and in the price answer; `date` is the day it was read on the
  // vendor's page at `url`.
  if (app.statusNote !== undefined && app.statusNote !== null) {
    noteErrors(app.statusNote, 'statusNote', STATUS_NOTE_MAX, 'the vendor page').forEach(bad);
    if (typeof app.statusNote === 'object' && !Array.isArray(app.statusNote) && isStr(app.discontinued)) {
      bad('statusNote is for products that are alive; a discontinued app has its own line');
    }
  }
  // Optional: what a reader has to know before using any of the free picks (a
  // platform's rule they break). Printed with the picks, on both pages.
  if (app.pageNote !== undefined && app.pageNote !== null) {
    noteErrors(app.pageNote, 'pageNote', PAGE_NOTE_MAX, 'the page it was read on').forEach(bad);
    if (!app.alternatives?.length) bad('pageNote is about the free picks, and there are none');
  }
  // Optional: the free picks keep the order of the file, not the one by stars.
  if (app.picksInOrder !== undefined && app.picksInOrder !== true) bad('picksInOrder must be true or left off');

  // Optional: the day the vendor stopped selling to new customers while the
  // service keeps running. The price is then labelled as for existing
  // customers, and the app is no longer listed as a paid alternative.
  if (app.salesEndedOn !== undefined && app.salesEndedOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(app.salesEndedOn)) {
    bad('salesEndedOn must be "YYYY-MM-DD" or null');
  }
  // Optional: the day we read that the vendor sells a different product under
  // this name. The page stays a review of the product as it was: the price is
  // labelled as the last one seen, and it is no longer a paid alternative. The
  // status note says what changed.
  if (app.productChangedOn !== undefined && app.productChangedOn !== null) {
    if (!isDay(app.productChangedOn)) bad('productChangedOn must be a real day, "YYYY-MM-DD", or null');
    if (!app.statusNote) bad('productChangedOn needs a statusNote that says what the vendor sells now');
    if (isStr(app.discontinued) || isStr(app.salesEndedOn)) bad('productChangedOn does not go together with discontinued or salesEndedOn');
  }
  // Optional: the day the service stops, as the vendor announced it. Until then
  // the price stays, but no page speaks of a saving and the app is no longer a
  // paid alternative.
  if (app.closesOn !== undefined && app.closesOn !== null) {
    if (!isDay(app.closesOn)) bad('closesOn must be a real day, "YYYY-MM-DD", or null');
    if (!app.statusNote) bad('closesOn needs a statusNote that says so');
  }
  if (!isStr(app.discontinued) && !isStr(app.salesEndedOn)) {
    for (const [field, text] of [
      ['statusNote.text', app.statusNote?.text],
      ['pricing.billingTerms', app.pricing?.billingTerms],
      ['pricing.plan', app.pricing?.plan],
    ]) {
      if (saysSalesEnded(text)) bad(`${field} says sales to new customers have ended: set salesEndedOn (or discontinued)`);
    }
  }

  // Optional: the product's own public code. `url` is the repository.
  if (app.openCode !== undefined) {
    openCodeErrors(app.openCode, ['url']).forEach((e) => bad(`openCode ${e}`));
    if (!isHttpsUrl(app.openCode?.url)) bad('openCode.url must be the repository, an https URL');
  }
  if (Array.isArray(app.priorArt)) {
    app.priorArt.forEach((p, i) => {
      if (p && typeof p === 'object' && limitedLicense(p) && /\bopen[- ]source\b/i.test(`${p.desc ?? ''} ${p.status ?? ''}`)) {
        bad(`priorArt[${i}] calls ${p.name} open source, but its license limits use`);
      }
      if (!p || typeof p !== 'object' || !isStr(p.name) || !isStr(p.url)) {
        bad(`priorArt[${i}] needs a name and a url`);
      }
    });
  }
  if (typeof app.slug === 'string' && Object.hasOwn(PATH_REDIRECTS, `/${app.slug}`)) {
    bad(`slug "${app.slug}" is a fixed redirect (src/lib/path-redirects.js)`);
  }
  // Optional: the shorter name the product is commonly known by ("Moz" for "Moz Pro"). The
  // alternatives page leads with it; the full name stays on the page.
  if (app.searchName !== undefined && (!isStr(app.searchName) || app.searchName.length > 40 || app.searchName.trim() !== app.searchName)) {
    bad('searchName must be a trimmed non-empty string of at most 40 characters');
  }
  // Optional: what the listed price buys when the app itself is free
  // ("Snapchat+" for Snapchat). The alternatives page names it with the price.
  if (app.paidExtra !== undefined && (!isStr(app.paidExtra) || app.paidExtra.length > 40 || app.paidExtra.trim() !== app.paidExtra)) {
    bad('paidExtra must be a trimmed non-empty string of at most 40 characters');
  }
  // "5 Umami alternatives" must not list Umami: on an app with an
  // alternatives page the short name may not be the name of one of its picks.
  if (isStr(app.searchName) && Array.isArray(app.alternatives) && app.alternatives.length >= ALTERNATIVES_PAGE_MIN) {
    const short = app.searchName.trim().toLowerCase();
    if (app.alternatives.some((a) => isStr(a?.name) && a.name.trim().toLowerCase() === short)) {
      bad(`searchName "${app.searchName}" is also the name of a listed alternative; leave searchName out`);
    }
  }
  if (app.relatedSlugs !== undefined && !isStrArray(app.relatedSlugs)) {
    bad('relatedSlugs must be an array of slugs');
  }
  // Optional: direct competitors that are in the directory; [] says there are
  // none. That each slug exists is checked across files (validateDirectory).
  if (app.competitorSlugs !== undefined) {
    const c = app.competitorSlugs;
    if (!Array.isArray(c) || !c.every(isSlug)) bad('competitorSlugs must be an array of slugs');
    else {
      if (c.length > COMPETITORS_MAX) bad(`competitorSlugs holds at most ${COMPETITORS_MAX} slugs, found ${c.length}`);
      if (c.includes(app.slug)) bad('competitorSlugs must not include the app itself');
      if (new Set(c).size !== c.length) bad('competitorSlugs has duplicates');
    }
  }

  if (Array.isArray(app.alternatives)) {
    if (app.alternatives.length > 8) {
      bad(`alternatives is capped at 8 curated entries, found ${app.alternatives.length}`);
    }
    const urls = new Set();
    app.alternatives.forEach((a, i) => {
      const where = `alternatives[${i}]`;
      if (!a || typeof a !== 'object' || Array.isArray(a)) return bad(`${where} must be an object`);
      if (!isStr(a.name)) bad(`${where}.name is required`);
      if (!isStr(a.url) || !/^https?:\/\//.test(a.url)) bad(`${where}.url must be an http(s) URL`);
      if (!ALT_TYPES.includes(a.type)) bad(`${where}.type must be ${ALT_TYPES.join(' | ')}`);
      if (a.type === 'open-source') {
        if (!isStr(a.repo) || !/^https?:\/\//.test(a.repo)) bad(`${where}.repo is required for open-source entries`);
        // not every code host counts stars; GitHub always does
        const starless = a.stars === null && isStr(a.repo) && !/^https?:\/\/github\.com\//.test(a.repo);
        if (!starless && (typeof a.stars !== 'number' || a.stars < 0)) bad(`${where}.stars is required for open-source entries`);
        if (!/^\d{4}-\d{2}$/.test(a.lastCommit ?? '')) bad(`${where}.lastCommit must be "YYYY-MM" for open-source entries`);
      } else if (a.type === 'free') {
        if (a.repo !== null) bad(`${where}.repo must be null for free entries`);
        if (a.stars !== null) bad(`${where}.stars must be null for free entries`);
        if (a.lastCommit !== null) bad(`${where}.lastCommit must be null for free entries`);
      }
      if (!Array.isArray(a.platforms) || a.platforms.length < 1 || !a.platforms.every((x) => ALT_PLATFORMS.includes(x))) {
        bad(`${where}.platforms needs 1+ of ${ALT_PLATFORMS.join(' | ')}`);
      }
      if (!isStr(a.desc)) bad(`${where}.desc is required`);
      // Open code behind a hosted plan is a field, and the text on it is made from that.
      if (a.openCode !== undefined) {
        if (a.type !== 'free') bad(`${where}.openCode is for a "free" entry; an open-source one has its license in facts`);
        else openCodeErrors(a.openCode).forEach((e) => bad(`${where}.openCode ${e}`));
      }
      if (a.type === 'free' && isStr(a.desc) && SAYS_OPEN_CODE.test(a.desc) && licenseKind(a.facts?.license ?? null) !== 'limited') bad(`${where}.desc says that code is open: use openCode`);
      // The vendor's own free plan: true or absent, and only on a free entry.
      if (a.ownFreePlan !== undefined && (a.ownFreePlan !== true || a.type !== 'free')) {
        bad(`${where}.ownFreePlan must be true on a "free" entry, or left out`);
      }
      if (!ALT_SELF_HOST.includes(a.selfHost)) bad(`${where}.selfHost must be ${ALT_SELF_HOST.join(' | ')}`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.checkedOn ?? '')) bad(`${where}.checkedOn must be "YYYY-MM-DD"`);
      // Optional: the day the vendor ends the product, as its own page says.
      // The pick is then listed last, with the date, and is gone after it.
      if (a.closesOn !== undefined || a.closesSource !== undefined) {
        if (!isDay(a.closesOn)) bad(`${where}.closesOn must be a real day, "YYYY-MM-DD", or left off`);
        if (!isHttpsUrl(a.closesSource)) bad(`${where}.closesSource must be the vendor's https page that says so`);
        if (isDay(a.closesOn) && isDay(a.checkedOn) && a.closesOn <= a.checkedOn) bad(`${where} was closed when it was checked: remove it`);
        if (app.alternatives.slice(i + 1).some((b) => b && b.closesOn === undefined)) bad(`${where} closes, so it belongs at the end of the list`);
      }
      if (a.partialFit !== undefined && a.partialFit !== true) bad(`${where}.partialFit must be true or left off`);
      // Optional verified fact block (license/runtime/install/data facts).
      // null inside it is data ("verified none"/"does not apply"), not "unknown":
      // anything unverifiable stays null and claims no source. A block that only
      // has the license says nothing about the rest: see isLicenseOnly.
      if (a.facts !== undefined) {
        const f = a.facts;
        const fw = `${where}.facts`;
        const strOrNull = (v) => v === null || isStr(v);
        if (!f || typeof f !== 'object' || Array.isArray(f)) bad(`${fw} must be an object`);
        else {
          if (!strOrNull(f.license)) bad(`${fw}.license must be a string (SPDX id or "proprietary-free") or null`);
          if (a.type === 'open-source' && isStr(f.license) && LIMITED_LICENSE.test(f.license)) {
            bad(`${fw}.license limits use, so type must be free, not open-source`);
          }
          if (a.type === 'free' && isStr(f.license) && OPEN_LICENSE.test(f.license) && !LIMITED_LICENSE.test(f.license)) {
            bad(`${fw}.license is open, so type must be open-source; a hosted plan is proprietary-free`);
          }
          if (isLicenseOnly(f)) {
            const extra = Object.keys(f).filter((k) => !['license', 'ownFreePlan', 'sources', 'checkedOn'].includes(k));
            if (!isStr(f.license)) bad(`${fw} without runs needs a license`);
            if (extra.length) bad(`${fw} with ${extra.join(', ')} needs runs too`);
          } else {
            if (!FACT_RUNS.includes(f.runs)) bad(`${fw}.runs must be ${FACT_RUNS.join(' | ')}`);
            for (const k of ['install', 'engines', 'dataFormat', 'gapVsPaid', 'setupBlocker']) {
              if (!strOrNull(f[k])) bad(`${fw}.${k} must be a string or null`);
            }
          }
          // The vendor's own hosting: what it costs, and the limits of the
          // free plan. `ownFreePlan` marks the free plan of a paid product.
          if (f.hosted !== undefined && !FACT_HOSTED.includes(f.hosted)) bad(`${fw}.hosted must be ${FACT_HOSTED.join(' | ')}`);
          if (f.hosted !== undefined && !['cloud', 'both'].includes(f.runs)) bad(`${fw}.hosted needs runs cloud | both`);
          if (f.freePlan !== undefined && !strOrNull(f.freePlan)) bad(`${fw}.freePlan must be a string or null`);
          if (f.freePlan != null && f.hosted !== 'free') bad(`${fw}.freePlan needs hosted "free"`);
          if (f.ownFreePlan !== undefined && f.ownFreePlan !== true) bad(`${fw}.ownFreePlan must be true or left off`);
          if (!Array.isArray(f.sources) || f.sources.length < 1 || !f.sources.every((s) => isStr(s) && /^https?:\/\//.test(s))) {
            bad(`${fw}.sources must be a non-empty array of URLs`);
          }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(f.checkedOn ?? '')) bad(`${fw}.checkedOn must be "YYYY-MM-DD"`);
          if (f.licenseCheckedOn !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(f.licenseCheckedOn) && f.licenseCheckedOn > (f.checkedOn ?? ''))) {
            bad(`${fw}.licenseCheckedOn must be "YYYY-MM-DD" and later than checkedOn; leave it out otherwise`);
          }
        }
      }
      if (a.url && urls.has(a.url)) bad(`${where}.url duplicates another entry`);
      urls.add(a.url);
    });
  }

  // One product, one name: the vendor's current one (src/lib/renamed-picks.js).
  for (const field of ['alternatives', 'rejectedAlternatives', 'priorArt']) {
    (Array.isArray(app[field]) ? app[field] : []).forEach((x, i) => {
      const now = newNameFor(x?.name);
      if (now) bad(`${field}[${i}] is called "${now}" now, not "${x.name}"`);
    });
  }

  if (Array.isArray(app.rejectedAlternatives)) {
    if (app.rejectedAlternatives.length > 8) {
      bad(`rejectedAlternatives is capped at 8, found ${app.rejectedAlternatives.length}`);
    }
    app.rejectedAlternatives.forEach((r, i) => {
      if (!r || typeof r !== 'object' || !isStr(r.name) || !isStr(r.desc)) {
        bad(`rejectedAlternatives[${i}] needs a name and a desc (the reason it fails)`);
      } else if (r.url !== null && !(isStr(r.url) && /^https?:\/\//.test(r.url))) {
        bad(`rejectedAlternatives[${i}].url must be an http(s) URL or null`);
      }
      if (r?.checkedOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(r.checkedOn)) {
        bad(`rejectedAlternatives[${i}].checkedOn must be "YYYY-MM-DD"`);
      }
    });
  }

  return problems;
}
