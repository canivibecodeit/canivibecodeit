/* Freshness signals from the dates of real checks in an app's data, never
   from the build time or today's date. */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/* The newest valid YYYY-MM-DD among `days`, or null. A day that does not
   parse, or lies after `now`, is not a check and is ignored. `now` only
   bounds the dates; it is never returned. */
export function newestDay(days, now = Date.now()) {
  let best = null;
  for (const d of days) {
    if (typeof d !== 'string' || !ISO_DAY.test(d)) continue;
    const t = Date.parse(`${d}T00:00:00Z`);
    if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d || t > now) continue;
    if (best == null || d > best) best = d;
  }
  return best;
}

const altDays = (app) => [app.pageNote?.date, ...(app.alternatives ?? []).flatMap((a) => [a.checkedOn, a.facts?.checkedOn, a.facts?.licenseCheckedOn])];

/* /<slug>: the newest check of anything on the page (price, tier table,
   status note, free alternatives). */
export function appLastChecked(app, now) {
  return newestDay([app.pricing?.checkedOn, app.pricing?.tiersCheckedOn, app.pricing?.tiersPricesUpdatedOn, app.statusNote?.date, ...altDays(app)], now);
}

/* /<slug>/alternatives: the newest check of the alternatives listed, the
   date the page prints as "last updated". */
export function alternativesLastChecked(app, now) {
  return newestDay(altDays(app), now);
}

/* WebPage block carrying dateModified, or nothing without a date. */
export function webPageLd(url, dateModified) {
  return dateModified ? [{ '@context': 'https://schema.org', '@type': 'WebPage', url, dateModified }] : [];
}
