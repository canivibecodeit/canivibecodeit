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

const live = (a) => a && a.priceMonthly != null && typeof a.discontinued !== 'string';
const sameText = (x, y) => typeof x === 'string' && typeof y === 'string' && x.trim().toLowerCase() === y.trim().toLowerCase() && x.trim() !== '';

/* Up to PAID_PICKS_MAX paid apps for the app's alternatives page, in this
   order: its competitorSlugs, its relatedSlugs in the same category, apps
   with the same subcategory, apps in the same category. Within the last two
   groups: most votes, then editorial weight, then name. Never the app
   itself, a duplicate, an app without a price or a discontinued one.
   `votes` = slug -> count (lib/db.js voteCounts). */
export function paidAlternatives(app, apps, votes = () => 0) {
  const bySlug = new Map(apps.map((a) => [a.slug, a]));
  const ranked = (list) =>
    [...list].sort(
      (a, b) => votes(b.slug) - votes(a.slug) || (b.pagePriority ?? 0) - (a.pagePriority ?? 0) || a.name.localeCompare(b.name)
    );
  const out = [];
  const seen = new Set([app.slug]);
  const add = (a) => {
    if (out.length >= PAID_PICKS_MAX || !live(a) || seen.has(a.slug)) return;
    seen.add(a.slug);
    out.push(a);
  };
  for (const s of app.competitorSlugs ?? []) add(bySlug.get(s));
  for (const s of app.relatedSlugs ?? []) {
    const a = bySlug.get(s);
    if (a?.category === app.category) add(a);
  }
  for (const a of ranked(apps.filter((a) => sameText(a.subcategory, app.subcategory)))) add(a);
  for (const a of ranked(apps.filter((a) => a.category === app.category))) add(a);
  return out;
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

/* The head for a page that shows `free` free picks and `paid` paid ones.
   `checked` = newest check date in the app's data (YYYY-MM-DD) or null. */
export function altHead(app, { name, seoName, free, paid, checked, now = new Date(), withYear = TITLE_YEAR }) {
  const year = now.getUTCFullYear();
  const showYear = withYear && typeof checked === 'string' && checked.startsWith(`${year}-`);
  const total = free + paid;
  const kinds = paid > 0 ? 'free, open-source and paid' : 'free and open-source';
  const price = app.priceMonthly != null ? ` ${app.name} itself costs $${app.priceMonthly}/mo.` : '';
  return {
    title: `${total} ${seoName} alternatives${showYear ? ` (${year})` : ''}: ${kinds}`,
    h1: paid > 0 ? `${name} alternatives: ${free} free & open-source, ${paid} paid` : `${name} alternatives: ${free} free & open-source picks`,
    description:
      paid > 0
        ? `${total} ${name} alternatives: ${free} free and open-source picks and ${paid} paid tools from the directory, each with its price and our verdict.${price}`
        : `${total} ${name} alternatives: ${free} free and open-source picks, with licence, stars and last activity checked.${price}`,
  };
}
