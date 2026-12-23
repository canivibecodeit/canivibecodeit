/* What the free plan of a paid product allows, as numbers: pricing.freeLimits
   of an entry (see CONTRIBUTING.md). The category guides compare these limits
   in a table (lib/category-hub.js); the sentence for the same plan is
   pricing.freeTierCaps, and capsProblems() keeps the two from disagreeing.
   Every text here is a value of the entry or a fixed pattern around it. */

/* The questions a table can ask. `head` is the column, `count` completes
   "9 of these 14 free plans limit ...", `words` are the nouns by which
   capsProblems() finds the same limit in the sentence. */
export const FREE_QUESTIONS = {
  users: { head: 'people', count: 'how many people can use it', words: /\b(?:users?|people|persons?|members?|teammates?|seats?|providers?|admins?|single-user)\b/ },
  links: { head: 'booking pages or types', count: 'how many booking pages or types you can have', words: /\b(?:links?|pages?|types?|services?)\b/ },
  bookings: { head: 'bookings', count: 'how many bookings or clients you can take', words: /\b(?:bookings?|meetings?|appointments?|events?|clients?)\b/ },
  calendars: { head: 'calendars', count: 'how many calendars you can connect', words: /\b(?:calendars?|two-way sync)\b/ },
  forms: { head: 'forms', count: 'how many forms you can have', words: /\b(?:forms?|surveys?|funnels?|items?|content pieces?)\b/ },
  responses: { head: 'responses', count: 'how many responses you can collect', words: /\b(?:responses?|submissions?|entries|results?|leads?)\b/ },
  badge: { head: 'their badge' },
  recordings: { head: 'recording', count: 'how much you can record', words: /\b(?:meetings?|recordings?|transcriptions?|transcripts?|minutes?|hours?|notes?)\b/ },
  length: { head: 'longest meeting', count: 'how long one meeting can be', words: /\b(?:minutes?|hours?|minute|hour|meeting length)\b/ },
  history: { head: 'kept for', count: 'how long or how much is kept', words: /\b(?:days?|months?|years?|minutes?|conversations?|storage|history)\b/ },
  ai: { head: 'AI use', count: 'how much of the AI you can use', words: /\b(?:notes?|ai minutes|reports?|summar(?:y|ies)|credits?|quer(?:y|ies)|questions?|chats?|suggestions?)\b/ },
};

/* Per category: the questions of its table, the same for every row, and the
   one or two of them the sentence above the table counts. */
export const FREE_TABLES = {
  'scheduling': { ask: ['users', 'links', 'bookings', 'calendars'], lead: ['links', 'bookings'] },
  'forms': { ask: ['forms', 'responses', 'users', 'badge'], lead: ['responses', 'badge'] },
  'meeting-notes': { ask: ['recordings', 'length', 'history', 'ai'], lead: ['recordings', 'history'] },
};

// A row needs this many answers; a table this many rows.
export const MIN_ANSWERS = 2;
export const MIN_ROWS = 5;

// A limit that is not a number. "limited": the vendor says so without a
// number. "unclear": the vendor's own pages give different answers, and one of
// them is no number (two different numbers go into `or`).
export const LIMIT_WORDS = ['unlimited', 'limited', 'unclear'];
const PERIODS = { day: 'a day', week: 'a week', month: 'a month', quarter: 'a quarter', year: 'a year', total: 'in total', unknown: '(period not stated)' };
const PER = ['user', 'team', 'form', 'recording', 'meeting'];
export const NOT_STATED = 'not stated';
// freeLimits.limits of a free plan whose limits nobody could read on the page.
export const UNREAD = 'unread';

const n = (v) => v.toLocaleString('en-US');

// "booking page" -> "booking pages", "minute of live suggestions" -> "minutes of ..."
export function plural(unit) {
  const [, head, rest] = unit.match(/^(.*?)((?: (?:of|with) .*)?)$/);
  if (/person$/.test(head)) return head.replace(/person$/, 'people') + rest;
  if (/[^aeiou]y$/.test(head)) return `${head.slice(0, -1)}ies${rest}`;
  return `${head}s${rest}`;
}

/* One limit as the table prints it: "1 event type", "300 minutes a month",
   "10 results per form", "unlimited", "limited, no number given",
   "15 credits a month, at most 5 a day", "10 meetings a month; unlimited in
   its apps", "30 minutes or 60 minutes (their pages disagree)",
   "unlimited AI summaries; AI chat included". */
export function limitText(limit) {
  if (limit == null) return NOT_STATED;
  if (limit === 'stays') return 'stays on the free plan';
  if (limit.number === 'unlimited') return `unlimited${limit.unit ? ` ${plural(limit.unit)}` : ''}${limit.note ? `; ${limit.note}` : ''}`;
  if (limit.number === 'limited') return 'limited, no number given';
  if (limit.number === 'unclear') return 'their pages disagree';
  const { or, most, note } = limit;
  return [
    amount(limit),
    or && ` or ${amount({ ...limit, ...or })} (their pages disagree)`,
    most && `, at most ${n(most.number)} ${PERIODS[most.period]}`,
    note && `; ${note}`,
  ].filter(Boolean).join('');
}

function amount({ number, unit, per, period }) {
  const what = number === 1 ? unit : plural(unit);
  return [number === 0 ? 'no' : n(number), what, per && `per ${per}`, period && PERIODS[period]].filter(Boolean).join(' ');
}

// Does the plan stop somewhere? Not when the vendor's pages leave that open.
const isLimited = (l) => l.number !== 'unlimited' && l.number !== 'unclear';

/* The first paid plan the entry names, with its price: a row of the plan
   table or, for an entry without one, the plan of the headline price. */
export function paidPlan(app) {
  const p = app.pricing ?? {};
  const name = p.freeLimits?.paidPlan;
  if (!name) return null;
  const tier = (p.tiers ?? []).find((t) => t.name === name);
  // A price we converted from another currency is not the vendor's figure.
  const converted = p.convertedFrom != null || /\bconverted (?:from|at)\b/i.test(tier?.notes ?? '');
  // A license for good next to the plan: the one payment some buyers prefer.
  const life = (p.tiers ?? []).filter((t) => t.once > 0 && /\blifetime\b/i.test(t.name)).sort((a, b) => a.once - b.once)[0];
  if (tier) {
    return {
      name, monthly: tier.monthly, yearly: tier.annualPerMonth, per: tier.per, converted,
      ...(tier.condition && { condition: tier.condition }),
      ...(life && { once: { name: life.name, price: life.once } }),
    };
  }
  if (!p.tiers && p.plan === name) return { name, monthly: app.priceMonthly, yearly: null, per: p.unit === 'per-seat' ? 'user' : 'flat', converted };
  return null;
}

// The pages behind a row besides `url`: `more` is one address or a list.
export const morePages = (f) => [f?.more ?? []].flat();

/* ---------- checks (validate-app.js, tests) ---------- */

const isStr = (v) => typeof v === 'string' && v.trim() !== '' && v === v.trim();

/* What is wrong with pricing.freeLimits, as short texts. */
export function freeLimitsProblems(app) {
  const f = app.pricing?.freeLimits;
  if (f === undefined || f === null) return [];
  if (typeof f !== 'object' || Array.isArray(f)) return ['pricing.freeLimits must be an object or null'];
  const bad = [];
  for (const k of Object.keys(f)) if (!['checkedOn', 'url', 'more', 'paidPlan', 'limits', 'only'].includes(k)) bad.push(`pricing.freeLimits has an unknown key "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.checkedOn ?? '') || Number.isNaN(Date.parse(f.checkedOn))) bad.push('pricing.freeLimits.checkedOn must be "YYYY-MM-DD"');
  if (!isStr(f.url) || !/^https:\/\/\S+$/.test(f.url)) bad.push('pricing.freeLimits.url must be the vendor page, an https URL');
  if (f.more !== undefined) {
    const pages = morePages(f);
    const ok = pages.length > 0 && pages.every((u) => isStr(u) && /^https:\/\/\S+$/.test(u)) && new Set([f.url, ...pages]).size === pages.length + 1;
    if (!ok) bad.push('pricing.freeLimits.more must be a second page of the vendor, an https URL, or a list of such pages');
  }
  if (f.only !== undefined && (!isStr(f.only?.free) || !isStr(f.only?.paid) || f.limits !== null || !f.paidPlan)) {
    bad.push('pricing.freeLimits.only is { free, paid } next to limits null and a paidPlan: what is free, and what needs that plan');
  }
  if (f.paidPlan !== undefined) {
    const paid = paidPlan(app);
    if (!paid) bad.push(`pricing.freeLimits.paidPlan "${f.paidPlan}" is not a plan of this entry`);
    else if (!(paid.monthly > 0) && !(paid.yearly > 0)) bad.push(`pricing.freeLimits.paidPlan "${f.paidPlan}" has no price`);
  }
  const says = freeSaid(app);
  if (f.limits === null) {
    if (says === 'yes') bad.push('pricing.freeLimits.limits is null (no free plan), but the plan table has a free plan');
    return bad;
  }
  if (f.limits === UNREAD) {
    if (says !== 'yes') bad.push('pricing.freeLimits.limits is "unread", but the plan table has no free plan');
    return bad;
  }
  if (!f.limits || typeof f.limits !== 'object' || Array.isArray(f.limits) || !Object.keys(f.limits).length) {
    bad.push('pricing.freeLimits.limits must be an object with at least one limit, null when there is no free plan, or "unread"');
    return bad;
  }
  if (says === 'no') bad.push('pricing.freeLimits.limits describes a free plan, but pricing.freeTierCaps says there is none');
  for (const [key, l] of Object.entries(f.limits)) {
    const w = `pricing.freeLimits.limits.${key}`;
    if (!Object.hasOwn(FREE_QUESTIONS, key)) bad.push(`${w} is not one of ${Object.keys(FREE_QUESTIONS).join(' | ')}`);
    else if (key === 'badge') {
      if (l !== 'stays') bad.push(`${w} must be "stays" (removing the vendor's badge needs a paid plan) or left out`);
    } else if (!l || typeof l !== 'object' || Array.isArray(l)) bad.push(`${w} must be an object`);
    else {
      const number = typeof l.number === 'number' && Number.isFinite(l.number) && l.number >= 0;
      if (!number && !LIMIT_WORDS.includes(l.number)) bad.push(`${w}.number must be a number or ${LIMIT_WORDS.join(' | ')}`);
      if ((number || l.unit !== undefined) && !isStr(l.unit)) bad.push(`${w}.unit is required with a number, in the singular`);
      const alone = l.number === 'unlimited' ? ['number', 'unit', 'note'] : ['number'];
      if (!number && Object.keys(l).some((k) => !alone.includes(k))) bad.push(`${w}: every other field goes with a number`);
      if (l.period !== undefined && !Object.hasOwn(PERIODS, l.period)) bad.push(`${w}.period must be ${Object.keys(PERIODS).join(' | ')}`);
      if (l.per !== undefined && !PER.includes(l.per)) bad.push(`${w}.per must be ${PER.join(' | ')}`);
      if (l.or !== undefined && (typeof l.or?.number !== 'number' || (l.or.period !== undefined && !Object.hasOwn(PERIODS, l.or.period)))) bad.push(`${w}.or must be the other number the vendor gives, with its period when that differs`);
      if (l.most !== undefined && (typeof l.most?.number !== 'number' || !Object.hasOwn(PERIODS, l.most.period))) bad.push(`${w}.most must be a number and a period`);
      if (l.note !== undefined && !isStr(l.note)) bad.push(`${w}.note must be a text`);
      for (const k of Object.keys(l)) if (!['number', 'unit', 'per', 'period', 'or', 'most', 'note'].includes(k)) bad.push(`${w} has an unknown key "${k}"`);
    }
  }
  return bad.length ? bad : capsProblems(app);
}

// The same reading of "is there a free plan" as lib/plan-facts.js, without
// its import (validate-app.js runs over drafts that may lack the fields).
function freeSaid(app) {
  const p = app.pricing ?? {};
  if (typeof p.freeTierCaps === 'string' && /^(?:there is )?no (?:[a-z-]+ ){0,2}free (?:tier|plan)\b/i.test(p.freeTierCaps.trim())) return 'no';
  return Array.isArray(p.tiers) && p.tiers.some((t) => t?.monthly === 0) ? 'yes' : null;
}

/* Where the sentence (freeTierCaps, printed on the app's page) does not say
   what the numbers say: every number, and every "unlimited", has to be in it
   next to its noun, and the $0 plan's own line may not give another number
   for the same thing. */
export function capsProblems(app) {
  const p = app.pricing ?? {};
  const limits = p.freeLimits?.limits;
  if (!limits || limits === UNREAD || typeof p.freeTierCaps !== 'string') return [];
  const free = (p.tiers ?? []).find((t) => t.monthly === 0);
  const bad = [];
  for (const [key, l] of Object.entries(limits)) {
    const { words } = FREE_QUESTIONS[key];
    if (!words || l.number === 'limited' || l.number === 'unclear') continue;
    for (const [field, text] of [['freeTierCaps', p.freeTierCaps], ['the $0 plan\'s limits', free?.limits]]) {
      if (typeof text !== 'string') continue;
      const numbers = [l.number, l.or?.number, l.most?.number].filter((x) => x !== undefined);
      if (!numbers.every((x) => saysLimit(text, x, words))) bad.push(`pricing.freeLimits says ${key}: ${limitText(l)}; ${field} does not`);
    }
  }
  return bad;
}

function saysLimit(text, number, words) {
  // "1,000 responses" -> "1000 responses"; a clause ends at ; . , "and" or "/"
  const clauses = text.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').split(/[;,]|\.(?!\d)|\band\b/);
  const want = number === 'unlimited' ? /\bunlimited\b/ : number === 0 ? /\b(?:no|0|cannot)\b/ : new RegExp(`(?<![\\d.])${number}(?![\\d.]*\\d)`);
  // "unlimited forms, responses and team members": the word carries over
  let carried = false;
  for (const c of clauses) {
    if (/\d/.test(c)) carried = false;
    if (/\bunlimited\b/.test(c)) carried = true;
    if (words.test(c) && (want.test(c) || (number === 'unlimited' && carried))) return true;
  }
  return false;
}

/* ---------- the table ---------- */

const daysOld = (day, now) => {
  const age = Math.floor((now - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  return age >= 0 ? age : Infinity;
};
export const isFresh = (app, maxDays, now) => {
  const day = app.pricing?.freeLimits?.checkedOn;
  return typeof day === 'string' && daysOld(day, now) <= maxDays;
};

/* The table of a category from the apps a new customer can buy, or null when
   too few of them have a recent check. Four groups: rows with enough answers,
   free plans with too few of them, products without a free plan, and free
   plans whose limits could not be read. */
export function freeTable(cat, apps, { maxDays, now = Date.now(), name = (a) => a.name }) {
  const def = Object.hasOwn(FREE_TABLES, cat) ? FREE_TABLES[cat] : null;
  if (!def) return null;
  const rows = [];
  const short = [];
  const none = [];
  const unread = [];
  const byName = [...apps].filter((a) => isFresh(a, maxDays, now)).sort((a, b) => name(a).localeCompare(name(b), 'en'));
  for (const app of byName) {
    const { limits, url, only = null, checkedOn } = app.pricing.freeLimits;
    const row = { slug: app.slug, name: name(app), url, more: morePages(app.pricing.freeLimits), checkedOn, paid: paidPlan(app) };
    if (!limits) {
      none.push({ ...row, only });
      continue;
    }
    if (limits === UNREAD) {
      unread.push(row);
      continue;
    }
    const answers = def.ask.map((key) => ({ key, limit: limits[key] ?? null, text: limitText(limits[key]) }));
    const said = answers.filter((a) => a.limit !== null);
    if (said.length >= MIN_ANSWERS) rows.push({ ...row, answers });
    else if (said.length) short.push({ ...row, text: said[0].text });
  }
  if (rows.length < MIN_ROWS) return null;
  return { cat, heads: def.ask.map((k) => FREE_QUESTIONS[k].head), rows, short, none, unread, lead: leadText(def, rows) };
}

/* "9 of these 13 free plans limit how many booking pages or types you can
   have, 6 of them to one. 2 limit how many bookings or clients you can take." */
function leadText(def, rows) {
  const verb = (count, plurals, one) => (count === 1 ? one : plurals);
  const out = [];
  def.lead.forEach((key, i) => {
    const values = rows.map((r) => r.answers.find((a) => a.key === key).limit).filter((l) => l !== null);
    const of = i === 0 ? `of these ${rows.length} free plans ` : '';
    if (key === 'badge') {
      const c = values.length;
      if (c) out.push(`${c} ${of}${verb(c, 'keep', 'keeps')} the vendor's badge on what you publish.`);
      return;
    }
    const limited = values.filter(isLimited);
    const one = limited.filter((l) => l.number === 1 && !l.per && !l.or).length;
    const c = limited.length;
    if (!c) return;
    out.push(`${c} ${of}${verb(c, 'limit', 'limits')} ${FREE_QUESTIONS[key].count}${one > 1 ? `, ${one} of them to one` : ''}.`);
  });
  return out.join(' ');
}

/* The names whose check is too old for the table on day `now`. */
export const staleFreeLimits = (apps, maxDays, now) => apps.filter((a) => a.pricing?.freeLimits && !isFresh(a, maxDays, now));
