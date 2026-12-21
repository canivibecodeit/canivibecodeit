/* <title> and meta description of NOT REALLY app pages, built from the
   app's data. Patterns only, never per-app prose. */
import { MOAT_TAGS } from './apps.js';

// "a", "a and b", "a, b and c"
const listJoin = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/* The labels of the app's moat tags, as its moat chips print them. */
export function moatLabels(app) {
  return (app.moatTags ?? []).filter((t) => MOAT_TAGS[t]).map((t) => MOAT_TAGS[t]);
}

/* The start is the query people type; the tail is facts: the first two moat
   tags, and the free alternatives count when the app has an alternatives
   page (pass 0 when it has none). */
export function noVerdictTitle(app, altPageCount) {
  const moat = moatLabels(app).slice(0, 2);
  const alts = altPageCount > 0 ? `${altPageCount} free alternatives` : '';
  const tail = moat.length > 0 ? `moat: ${moat.join(', ')}${alts ? ` + ${alts}` : ''}` : alts;
  return `Can I vibecode ${app.name}? NOT REALLY${tail ? ` · ${tail}` : ''}`;
}

/* Price line (as the page builds it), why it survives in the moat tags' own
   words, free alternatives count. */
export function noVerdictDescription(app, { priceLine, altCount, shortName = app.name }) {
  const moat = moatLabels(app);
  const why = moat.length > 0 ? `Why it survives vibecoding: ${listJoin(moat)}.` : "Here's why it survives vibecoding.";
  const alts = altCount > 0 ? ` ${altCount} free alternative${altCount === 1 ? '' : 's'} to ${shortName}.` : '';
  return `NOT REALLY: ${app.name} ${priceLine}. ${why}${alts}`;
}
