/* The /<slug>/alternatives page: names, picks and the head (title, H1,
   description), built from app data only. */

/* The name the page leads with: the app's searchName (the shorter name
   people search for) when it has one, else its display name (first of a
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
