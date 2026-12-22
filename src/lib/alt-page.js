/* The /<slug>/alternatives page: names, picks and the head (title, H1,
   description), built from app data only. */
import { createHash } from 'node:crypto';
import { formatLicense, hasLivePrice, isClosedToNew, isGone, isRepurposed, priceLabel, priceRemark } from './apps.js';
import { listNames, priceClause } from './plan-facts.js';

/* The name the page leads with: the app's searchName (the shorter name
   the product is commonly known by) when it has one, else its display name (first of a
   pair). The full product name still appears on the page. */
export function altSearchName(app) {
  return app.searchName ?? app.name.split(' / ')[0];
}

/* ---------- paid alternatives: other apps in the directory ---------- */

export const PAID_PICKS_MAX = 8;

// Gone, no longer sold to new customers (salesEndedOn) or replaced by a
// different product (productChangedOn): not a paid pick.
const listed = (a) => a && !isGone(a) && !isClosedToNew(a) && !isRepurposed(a);

/* Is a paid pick the same product as one of the free picks ("Kumospace" next
   to "Kumospace Free")? Decided from names and websites, two ways:
   - the names are equal once the words for an edition are left out
     ("Cal.com Teams" / "Cal.com Free", "Umami Cloud" / "Umami");
   - both live on the same website and start with the same word ("Discord
     Nitro" / "Discord Free"), unless several apps in the directory share that
     website: Zoho Books and Zoho Invoice are two products. */
const EDITION_WORDS = new Set([
  'free', 'basic', 'starter', 'lite', 'core', 'community', 'edition', 'team', 'teams',
  'cloud', 'self', 'hosted', 'plus', 'pro', 'premium', 'professional',
]);
const nameWords = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
const productName = (name) => {
  const words = nameWords(name);
  return (words.some((w) => !EDITION_WORDS.has(w)) ? words.filter((w) => !EDITION_WORDS.has(w)) : words).join(' ');
};
const website = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};
const appWebsite = (a) => website(`https://${a.domain}`);

export function sameProduct(paidApp, freePick, apps) {
  if (paidApp.name.split(' / ').some((n) => productName(n) === productName(freePick.name))) return true;
  const site = appWebsite(paidApp);
  if (site == null || site !== website(freePick.url)) return false;
  if (nameWords(paidApp.name)[0] !== nameWords(freePick.name)[0]) return false;
  return !apps.some((a) => a.slug !== paidApp.slug && appWebsite(a) === site);
}

/* Up to PAID_PICKS_MAX direct rivals for the app's alternatives page: its
   competitorSlugs in their order when it has them, otherwise its
   relatedSlugs in the same category. Nothing else fills the list; fewer
   picks (or none) is fine. Apps without a fixed monthly price are shown
   (the page prints "varies"); discontinued apps, the app itself,
   duplicates and products already among the free picks are skipped. */
export function paidAlternatives(app, apps) {
  const bySlug = new Map(apps.map((a) => [a.slug, a]));
  // An empty competitorSlugs says "no direct rival in the directory": no paid
  // picks, and no fallback to the related apps.
  const rivals = Array.isArray(app.competitorSlugs);
  const slugs = rivals ? app.competitorSlugs : app.relatedSlugs ?? [];
  const out = [];
  const seen = new Set([app.slug]);
  for (const slug of slugs) {
    const a = bySlug.get(slug);
    if (out.length >= PAID_PICKS_MAX || !listed(a) || seen.has(a.slug)) continue;
    if (!rivals && a.category !== app.category) continue;
    if ((app.alternatives ?? []).some((f) => sameProduct(a, f, apps))) continue;
    seen.add(a.slug);
    out.push(a);
  }
  return out;
}

/* Price cell of a paid pick: the monthly price as the app page prints it,
   or "varies" for an app without a fixed monthly price. */
export function paidPrice(a) {
  return priceLabel(a);
}

/* ItemList entry for a paid pick: a plain list item pointing at our page
   for it, like the free picks. The price stays on the page only. */
export function paidListItem(a, position) {
  return { '@type': 'ListItem', position, name: a.name, url: `https://canivibecodeit.com/${a.slug}` };
}

/* ---------- head: title, H1, description ---------- */

// When on, the year goes in the title only while the newest check in the
// app's data is from the current year. Off for now: every check date is from
// one year, so the year would leave every title at once on 1 January.
export const TITLE_YEAR = false;

/* A fixed one-in-five group of alternatives pages keeps the head it had
   before the paid picks were added, so the two can be compared. Chosen by
   a hash of the slug (stable, never by hand); apps with a searchName are
   never in it. */
export function keepsLegacyHead(app) {
  if (app.searchName !== undefined) return false;
  return createHash('sha256').update(`alt-head:${app.slug}`).digest().readUInt32BE(0) % 5 === 0;
}

/* The head as it was: free picks only. */
export function legacyAltHead(name, seoName, free) {
  return {
    title: `${free} ${seoName} alternatives: free, open source, or one prompt away`,
    h1: `${name} alternatives: ${free} free & open-source picks`,
    description: `Every real ${name} alternative: free tiers, open source picks, self-hosted options, and whether an AI agent can just build you one. GitHub stars and last activity checked, no pay-to-list.`,
  };
}

// "1 paid tool", "8 paid tools".
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* The head for a page that shows `free` free picks and `paid` paid ones.
   `name` is the page name (searchName, or the first of a pair), used
   throughout, the price clause included. `checked` = newest check date in
   the app's data (YYYY-MM-DD) or null. */
export function altHead(app, { name, seoName, free, paid, checked, now = new Date(), withYear = TITLE_YEAR }) {
  const year = now.getUTCFullYear();
  const showYear = withYear && typeof checked === 'string' && checked.startsWith(`${year}-`);
  const total = free + paid;
  const kinds = paid > 0 ? 'free, open-source and paid' : 'free and open-source';
  const price = app.priceMonthly != null ? ` ${name} itself ${hasLivePrice(app) ? 'costs ' : ''}${priceLabel(app)}${priceRemark(app)}.` : '';
  const freePicks = count(free, 'free and open-source pick', 'free and open-source picks');
  return {
    title: `${total} ${seoName} alternatives${showYear ? ` (${year})` : ''}: ${kinds}`,
    h1: paid > 0 ? `${name} alternatives: ${free} free & open-source, ${paid} paid` : `${name} alternatives: ${count(free, 'free & open-source pick', 'free & open-source picks')}`,
    description:
      paid > 0
        ? `${total} ${name} alternatives: ${freePicks} and ${count(paid, 'paid tool', 'paid tools')} from the directory, each with its pricing and our verdict.${price}`
        : `${total} ${name} alternatives: ${freePicks}, with licence, stars and last activity checked.${price}`,
  };
}

/* ---------- the page's own answers ---------- */

const ANSWER_PICKS = 3;
// The first picks as the page orders them, each product named once.
const namedPicks = (picks) => picks.filter((p, i) => picks.findIndex((x) => x.name === p.name) === i).slice(0, ANSWER_PICKS);

/* First sentence of the page, true and complete by itself: the first free
   picks as the page orders them, what the app costs, how many paid tools
   follow. `picks` are the free picks shown, `paid` the number of paid ones. */
export function altIntro(app, { name, picks, paid }) {
  const clause = priceClause(app);
  const more = paid > 0 ? `this page also lists ${count(paid, 'paid alternative', 'paid alternatives')}` : '';
  const rest = [clause && `${name} itself${clause}`, more].filter(Boolean).join(', and ');
  return `Free alternatives to ${name} include ${listNames(namedPicks(picks).map((p) => p.name))}${rest && `; ${rest}`}.`;
}

const PLATFORM_NAMES = {
  macos: 'macOS', windows: 'Windows', linux: 'Linux', ios: 'iOS', android: 'Android',
  'browser-extension': 'browser extension', cli: 'command line',
};

// "Penpot (MPL-2.0; web, self-hosted)"
function pickWithFacts(pick) {
  const license = pick.facts?.license;
  const terms =
    license === 'proprietary-free' ? 'free, closed source'
      : license && !license.includes('(') ? formatLicense(license)
        : pick.type === 'open-source' ? 'open source' : 'free';
  const platforms = (pick.platforms ?? []).map((p) => PLATFORM_NAMES[p] ?? p).join(', ');
  return `${pick.name} (${[terms, platforms].filter(Boolean).join('; ')})`;
}

/* "What is a free alternative to X?" */
export function freeAlternativeAnswer({ name, picks, checked }) {
  const rest = new Set(picks.map((p) => p.name)).size - ANSWER_PICKS;
  return `Free alternatives to ${name} include ${listNames(namedPicks(picks).map(pickWithFacts))}.${
    rest > 0 ? ` This page lists ${rest} more.` : ''
  }${checked ? ` Last checked ${checked}.` : ''}`;
}
