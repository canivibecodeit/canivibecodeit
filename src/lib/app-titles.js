/* <title> and meta description of NOT REALLY app pages, built from the
   app's data. Patterns only, never per-app prose. */
import { MOAT_TAGS } from './apps.js';

// "a", "a and b", "a, b and c"
const listJoin = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/* The labels of the app's moat tags, as its moat chips print them. */
export function moatLabels(app) {
  return (app.moatTags ?? []).filter((t) => MOAT_TAGS[t]).map((t) => MOAT_TAGS[t]);
}

// Titles longer than this get rewritten in search results, often to the H1,
// which drops the verdict.
export const TITLE_MAX = 70;

// What search results show of a description.
export const DESCRIPTION_MAX = 160;

/* The start is the query people type and never changes; the tail is the free
   alternatives count when the app has an alternatives page (pass 0 when it
   has none), else "why it survives". A tail that would take the title past
   TITLE_MAX is left off; the name is never cut. */
export function noVerdictTitle(app, altPageCount) {
  const start = `Can I vibecode ${app.name}? NOT REALLY`;
  const tail = altPageCount > 0 ? `${altPageCount} free alternative${altPageCount === 1 ? '' : 's'}` : 'why it survives';
  const full = `${start} · ${tail}`;
  return full.length <= TITLE_MAX ? full : start;
}

/* Price line (as the page builds it), why it survives in the moat tags' own
   words, free alternatives count. */
export function noVerdictDescription(app, { priceLine, altCount, shortName = app.name, subject = app.name }) {
  const moat = moatLabels(app);
  const why = moat.length > 0 ? `Why it survives vibecoding: ${listJoin(moat)}.` : "Here's why it survives vibecoding.";
  const text = `NOT REALLY: ${subject} ${priceLine}. ${why}`;
  if (!(altCount > 0)) return text;
  const alts = `${altCount} free alternative${altCount === 1 ? '' : 's'}`;
  const full = `${text} ${alts} to ${shortName}.`;
  // The name stands at the start already: a text that is too long leaves it out here.
  return full.length <= DESCRIPTION_MAX ? full : `${text} ${alts}.`;
}
