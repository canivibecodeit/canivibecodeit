/* The /<slug>/alternatives page: names, picks and the head (title, H1,
   description), built from app data only. */
import { createHash } from 'node:crypto';

/* The name the page leads with: the app's searchName (the shorter name
   the product is commonly known by) when it has one, else its display name (first of a
   pair). The full product name still appears on the page. */
export function altSearchName(app) {
  return app.searchName ?? app.name.split(' / ')[0];
}

/* ---------- paid alternatives: other apps in the directory ---------- */

export const PAID_PICKS_MAX = 8;

const listed = (a) => a && typeof a.discontinued !== 'string';

/* Up to PAID_PICKS_MAX direct rivals for the app's alternatives page: its
   competitorSlugs in their order when it has them, otherwise its
   relatedSlugs in the same category. Nothing else fills the list; fewer
   picks (or none) is fine. Apps without a fixed monthly price are shown
   (the page prints "varies"); discontinued apps, the app itself and
   duplicates are skipped. */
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
    seen.add(a.slug);
    out.push(a);
  }
  return out;
}

/* Price cell of a paid pick: the monthly price as the app page prints it,
   or "varies" for an app without a fixed monthly price. */
export function paidPrice(a) {
  return a.priceMonthly != null ? `$${a.priceMonthly}/mo` : 'varies';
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
  const price = app.priceMonthly != null ? ` ${name} itself costs $${app.priceMonthly}/mo.` : '';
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
