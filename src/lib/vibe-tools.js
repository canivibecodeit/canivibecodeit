/* /best-vibe-coding-tools: the comparison, built from src/data/vibe-tools.json
   (what each vendor publishes, with the day it was read) and the app entries.
   Every sentence is a field, or a fixed pattern filled from fields, and nothing
   here ranks a tool. A field that could not be read is null: the page then says
   "not stated" instead of guessing.

   One tool in the file:
     name, url, icon      icon only for a tool without an entry
     slugs                its entries in data/apps (one plan can cover two)
     group                a key of TOOL_GROUPS
     what                 what it is, a few words
     was                  { name, short, text }: an older product this one replaced
     runs                 any of the keys of RUNS
     free                 { has, text, more, card, returns }: returns = the
                          allowance comes back every month
     plans                [{ name, monthly, yearly, per }], cheapest first;
                          yearly = per month when billed yearly; per is set only
                          when the price is not for one person's own account;
                          from = larger sizes of the plan cost more;
                          tier = the plan's name in the entry, whose price is
                          then the one printed; noYearly = the vendor gives two
                          yearly prices, so none is printed
     credits              { extra: optional|automatic|null, text, unused, carriesOver }
                          extra = whether usage past the plan is charged unasked
     code                 { keep, text }
     included             { database, login, hosting, text }
     models, limit        text or null
     allThree             one plan has Claude, GPT and Gemini models
     editor               a code editor, or made for the one you have
     ownKeys              text: works on your own AI account or keys, without a plan
     partOf, partNote     part of this AI subscription; what that leaves out
     chatgptPlan          a ChatGPT plan can be connected: the limit, or ''
     checkedOn, sources   the oldest check behind the row; [{ label, url }]
   Yes/no fields are true, false or null (not known, or does not apply). */
import { ALTERNATIVES_PAGE_MIN, alternativeProducts, formatUsd, getApp, productPageLink, VERDICTS } from './apps.js';
import { newestDay } from './freshness.js';
import { freePlan, listNames } from './plan-facts.js';
import FILE from '../data/vibe-tools.json' with { type: 'json' };

export const TOOL_GROUPS = {
  builder: 'Build an app from a prompt',
  editor: 'Code in an editor',
  terminal: 'Code from the terminal',
  agent: 'Hand over whole tasks',
};
export const RUNS = { browser: 'browser', desktop: 'desktop', editor: 'editor', terminal: 'terminal', phone: 'phone' };
export const UNKNOWN = 'not stated';

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/* A plan the entry has too takes the entry's price, so this page and the app's
   page cannot say different things. A value the entry does not have stays the
   file's. */
export function withEntryPrices(t, entry = getApp(t.slugs[0])) {
  const tiers = entry?.pricing?.tiers ?? [];
  return {
    ...t,
    plans: t.plans.map((p) => {
      const tier = p.tier && tiers.find((x) => x.name === p.tier);
      if (!tier) return p;
      return { ...p, monthly: tier.monthly ?? p.monthly, yearly: p.noYearly ? null : (tier.annualPerMonth ?? p.yearly) };
    }),
  };
}
const TOOLS = FILE.tools.map((t) => withEntryPrices(t));

/* Alphabetical inside a group: the order says nothing about quality. */
export const toolGroups = (tools = TOOLS) =>
  Object.entries(TOOL_GROUPS)
    .map(([key, title]) => ({ key, title, tools: tools.filter((t) => t.group === key).sort(byName) }))
    .filter((g) => g.tools.length);
export const vibeTools = (tools = TOOLS) => toolGroups(tools).flatMap((g) => g.tools);

// The app entries among them; their pages link back to this one.
export const VIBE_CODING_TOOL_SLUGS = new Set(TOOLS.flatMap((t) => t.slugs));

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const toolId = (t) => t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/* ---------- table cells ---------- */

export const runsText = (t) => cap(t.runs.map((r) => RUNS[r]).join(', '));

export const freeText = (t) => t.free.text ?? (t.free.has === false ? 'No free plan' : cap(UNKNOWN));

const usd = (n) => `$${formatUsd(n, { grouped: true })}`;

export function planPrice(p) {
  const who = p.per ? ` ${p.per}` : '';
  if (p.monthly == null && p.yearly == null) return 'price on request';
  if (p.monthly == null) return `${usd(p.yearly)} a month${who}, billed yearly`;
  return `${p.from ? 'from ' : ''}${usd(p.monthly)} a month${who}${p.yearly != null && p.yearly < p.monthly ? ` (${usd(p.yearly)} if billed yearly)` : ''}`;
}
export const paidPlans = (t) => (t.plans ?? []).filter((p) => (p.monthly ?? p.yearly) !== 0);
export const firstPaid = (t) => paidPlans(t)[0] ?? null;

export const creditsText = (t) => t.credits.text ?? cap(UNKNOWN);
// a tool without paid plans has no credits to lose
export const unusedText = (t) => t.credits.unused ?? (paidPlans(t).length ? cap(UNKNOWN) : null);
export const modelsText = (t) => t.models ?? cap(UNKNOWN);
export const chatgptText = (t) => (t.chatgptPlan == null ? null : `Can be connected${t.chatgptPlan ? `: ${t.chatgptPlan}` : ''}`);
export const codeText = (t) => t.code.text ?? cap(UNKNOWN);

/* "Database and hosting included, login not." Unknown parts are not named. */
export function includesText(t) {
  if (t.included.text) return t.included.text;
  const names = ['database', 'login', 'hosting'];
  const yes = names.filter((k) => t.included[k] === true);
  const no = names.filter((k) => t.included[k] === false);
  if (!yes.length && !no.length) return null;
  if (!yes.length) return `Not included: ${listNames(no)}`;
  return `${cap(listNames(yes))} included${no.length ? `; ${listNames(no)} not included` : ''}`;
}

/* ---------- what fits whom: conditions, each read from one or two fields ---------- */

const builder = (t) => t.group === 'builder';
const hasText = (v) => typeof v === 'string' && v.trim() !== '';
const shortName = (t) => t.name.replace(/ \(.*\)$/, '');

// The rule is the same for almost every tool, so the card names the exceptions.
const automaticText = (found) =>
  `${listNames(found.map(shortName))} ${found.length === 1 ? 'keeps' : 'keep'} charging unless you set a limit; with the other plans here, extra usage costs money only if you buy it or switch it on`;

function subscriptionText(found, all) {
  const link = all.filter((t) => t.chatgptPlan != null);
  return [
    'The coding agent is part of that subscription',
    ...found.map((t) => t.partNote).filter(Boolean),
    link.length && `A ChatGPT plan can also be connected to ${listNames(link.map((t) => shortName(t) + (t.chatgptPlan ? ` (${t.chatgptPlan})` : '')))}`,
  ].filter(Boolean).join(' · ');
}

// [who, what, test, warning]: a warning names tools to look out for, not tools that fit.
const CONDITIONS = [
  ['You have never written code', 'Runs in the browser, with database, login and hosting included',
    (t) => t.runs.includes('browser') && ['database', 'login', 'hosting'].every((k) => t.included[k] === true)],
  ['You want to keep building for free', 'An app builder with a free allowance that comes back every month', (t) => builder(t) && t.free.has === true && t.free.returns === true],
  ['You do not want to give a card', 'The vendor says the free plan needs none', (t) => t.free.has === true && t.free.card === false],
  ['You want to take your app with you', 'An app builder whose code you can download or sync to Git', (t) => builder(t) && t.code.keep === true],
  ['You do not build every month', 'Unused credits carry over on the first paid plan', (t) => t.credits.carriesOver === true],
  ['You want no bill beyond the plan', automaticText, (t) => t.credits.extra === 'automatic', true],
  ['You want to build on a phone', 'An app builder with a phone app', (t) => builder(t) && t.runs.includes('phone')],
  ['You want a code editor', 'An editor with AI, or AI made for the editor you have', (t) => t.editor === true],
  ['You work in the terminal', 'Runs in the window where you type commands', (t) => t.runs.includes('terminal')],
  ['You already pay for ChatGPT, Claude or Google AI', subscriptionText, (t) => t.partOf != null],
  ['You have your own AI account or keys', 'No plan needed: you pay the AI provider for what you use', (t) => hasText(t.ownKeys)],
  ['You want Claude, GPT and Gemini', 'Models of all three in one paid plan', (t) => t.allThree === true],
];

export const conditions = (tools = vibeTools()) =>
  CONDITIONS.map(([who, what, test, warning = false]) => {
    const found = tools.filter(test);
    return { who, what: typeof what === 'function' ? what(found, tools) : what, tools: found, warning };
  }).filter((c) => c.tools.length);

/* Open-source tools our entries list as alternatives to several tools here. */
export const leftOut = FILE.leftOut;
export function openSourcePicks(tools = vibeTools(), max = 6) {
  const out = new Set([...leftOut, ...tools].map((x) => x.name.toLowerCase()));
  return alternativeProducts()
    .filter((p) => p.type === 'open-source' && !out.has(p.name.toLowerCase()))
    .map((p) => ({
      name: p.name,
      href: productPageLink(p.name, p.url) ? `/alternative/${p.slug}` : p.url,
      for: tools.filter((t) => p.pairings.some(({ app }) => t.slugs.includes(app.slug))).map((t) => t.name).sort(),
    }))
    .filter((p) => p.for.length > 1)
    .sort((a, b) => b.for.length - a.for.length || byName(a, b))
    .slice(0, max);
}

/* ---------- head, questions, dates ---------- */

/* The words people search stay in front. No year and no date, so neither the
   title nor the h1 changes by itself. */
export const pageTitle = (n) => `${n} best vibe coding tools: free plans, prices and limits compared`;
export const PAGE_H1 = 'The best vibe coding tools, compared by free plan and price';

export function pageDescription(tools = vibeTools()) {
  const free = tools.filter((t) => t.free.has).length;
  return `${tools.length} vibe coding tools side by side, ${free} of them free to start: where each one runs, the first paid price, what happens when credits run out and whether you keep the code.`;
}

export function questions(tools = vibeTools()) {
  const names = (test) => tools.filter(test).map((t) => t.name);
  const free = names((t) => t.free.has === true);
  const none = names((t) => t.free.has === false);
  const keep = names((t) => t.group === 'builder' && t.code.keep === true);
  const rated = (v) => tools.flatMap((t) => t.slugs).filter((s) => getApp(s).verdict === v).map((s) => appName(s, tools));
  const was = tools.filter((t) => t.was);
  const verdicts = Object.entries(VERDICTS)
    .map(([v, { label }]) => [label, rated(v)])
    .filter(([, xs]) => xs.length);
  return [
    { q: 'What is vibe coding?', a: 'Describing what you want in plain language and letting an AI agent write, run and fix the code.' },
    free.length && {
      q: 'Which vibe coding tools are free?',
      a: `${listNames(free)} can be started for free, with the limits in the table.${none.length ? ` ${listNames(none)} ${none.length === 1 ? 'has' : 'have'} no free plan.` : ''}`,
    },
    keep.length && { q: 'Which app builders let you keep the code?', a: `${listNames(keep)}.` },
    was.length && { q: `What happened to ${listNames(was.map((t) => t.was.name))}?`, a: was.map((t) => `${t.was.text}.`).join(' ') },
    verdicts.length && {
      q: 'Can AI rebuild these tools too?',
      a: `Our verdicts: ${verdicts.map(([label, xs]) => `${label} for ${listNames(xs)}`).join('; ')}.`,
    },
  ].filter(Boolean);
}

export const lastChecked = (tools = FILE.tools, now) => newestDay(tools.map((t) => t.checkedOn), now);
export const oldestCheck = (tools = FILE.tools) => tools.map((t) => t.checkedOn).sort()[0] ?? null;

/* What to call an entry on this page: the tool's name today, or the entry's own
   name when one row covers two entries. */
function appName(slug, tools) {
  const t = tools.find((x) => x.slugs.includes(slug));
  return t.slugs.length === 1 ? t.name : getApp(slug).name.split(' / ').at(-1);
}

/* The tool's pages here: each entry's verdict, and its alternatives if any. */
export const toolApps = (t) =>
  t.slugs.map((slug) => {
    const app = getApp(slug);
    return {
      slug,
      name: t.slugs.length > 1 ? app.name.split(' / ').at(-1) : null,
      verdict: app.verdict,
      alternatives: (app.alternatives?.length ?? 0) >= ALTERNATIVES_PAGE_MIN,
    };
  });

/* ---------- is the file fit to publish? ---------- */

const CHECKER_WORDS = /unverified|could not (?:be )?(?:read|verified|confirm)|re-?check|\bTODO\b|—/i;

/* Problems with one tool, as short texts. A single unknown is fine, but a tool
   needs at least three of the five main answers to be worth a row. */
export function toolProblems(t, now) {
  const bad = [];
  for (const k of ['name', 'url', 'what', 'checkedOn']) if (!hasText(t[k])) bad.push(`${k} is missing`);
  if (!(t.group in TOOL_GROUPS)) bad.push(`group "${t.group}"`);
  if (!t.runs?.length || t.runs.some((r) => !(r in RUNS))) bad.push('runs');
  for (const s of t.slugs ?? []) if (!getApp(s)) bad.push(`no entry ${s}`);
  if (![true, false, null].includes(t.free?.has)) bad.push('free.has');
  if (!['optional', 'automatic', null].includes(t.credits?.extra)) bad.push('credits.extra');
  const prices = paidPlans(t).slice(0, 3).map((p) => p.monthly ?? p.yearly);
  if (prices.some((p, i) => p == null || p < prices[0] || !(p > 0))) bad.push('plans are not cheapest first');
  if (!t.sources?.length || t.sources.some((s) => !s.label || !/^https:\/\//.test(s.url))) bad.push('sources');
  if (newestDay([t.checkedOn], now) == null) bad.push('checkedOn is not a past day');
  const known = [t.free?.has != null, firstPaid(t) != null || (t.plans?.length === 0 && t.free?.has === true), hasText(t.credits?.text), t.code?.keep != null, hasText(t.limit)].filter(Boolean).length;
  if (known < 3) bad.push(`only ${known} of 5 answers known`);
  for (const s of [t.what, t.was?.text, t.free?.text, t.free?.more, t.credits?.text, t.credits?.unused, t.code?.text, t.included?.text, t.models, t.limit, t.ownKeys, t.partNote, t.chatgptPlan]) {
    if (s && CHECKER_WORDS.test(s)) bad.push(`wording: ${s.slice(0, 50)}`);
  }
  return bad;
}

/* Where the file and the app's own entry disagree, however old either check is:
   two pages must not say different things. `get` is for the test. */
export function entryConflicts(t, get = getApp) {
  return t.slugs.flatMap((slug) => {
    const app = get(slug);
    const caps = app.pricing?.freeTierCaps ?? '';
    const tiers = app.pricing?.tiers ?? [];
    const out = [];
    const free = freePlan(app);
    if (t.free.has === true && free !== 'yes') out.push(`${slug}: the entry says there is no free plan`);
    if (t.free.has === false && free === 'yes') out.push(`${slug}: the entry has a free plan`);
    if (t.free.has === true && t.free.returns === false && /credits?(?: ?\/ ?| a | per )month|monthly credits/i.test(caps)) {
      out.push(`${slug}: the entry gives the free credits every month`);
    }
    if (t.free.returns === true && /one-time/i.test(caps)) out.push(`${slug}: the entry gives the free credits once`);
    const price = app.priceMonthly;
    if (price > 0 && !t.plans.some((x) => x.monthly === price || x.yearly === price)) out.push(`${slug}: the entry's price is ${price}`);
    for (const p of t.plans) {
      if (!p.tier) continue;
      const tier = tiers.find((x) => x.name === p.tier);
      if (!tier) out.push(`${slug}: the entry has no plan ${p.tier}`);
      else if (tier.monthly != null && tier.monthly !== p.monthly) out.push(`${slug}: ${p.name} is ${tier.monthly} in the entry`);
      else if (tier.annualPerMonth != null && !p.noYearly && tier.annualPerMonth !== p.yearly) out.push(`${slug}: ${p.name} is ${tier.annualPerMonth} a month, billed yearly, in the entry`);
    }
    return out;
  });
}
