/* What an app's plan table says, for sentences on the pages. Read from
   pricing.tiers and pricing.freeTierCaps only, never from prose. */

// "no free tier; 14-day trial", "no permanent free tier; ...". The leading
// "no" is how the field says it; "no numeric cap" further on does not count.
const SAYS_NO_FREE = /^(?:there is )?no (?:[a-z-]+ ){0,2}free (?:tier|plan)\b/i;

/* Does the vendor sell a free plan? 'yes' (a $0 plan in the table), 'no' (the
   data says there is none) or null (not known). A $0 row next to "no free
   tier" is a trial or a pay-as-you-go plan, so the sentence wins. */
export function freePlan(app) {
  const p = app.pricing ?? {};
  if (typeof p.freeTierCaps === 'string' && SAYS_NO_FREE.test(p.freeTierCaps.trim())) return 'no';
  if (Array.isArray(p.tiers) && p.tiers.some((t) => t.monthly === 0)) return 'yes';
  return null;
}

// "A", "A and B", "A, B and C"
export const listNames = (names) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
