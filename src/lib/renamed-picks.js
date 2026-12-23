/* Free picks whose vendor gave them another name. An entry uses the name the
   vendor uses today; the validator refuses the old one everywhere, so the
   same product never stands under two names. `was` is printed next to the name
   for readers who know the old one, `slug` keeps the address of the product's
   page (/alternative/<slug>) where it would change with the name. */
export const RENAMED_PICKS = [
  { old: 'NotebookLM', name: 'Gemini Notebook', was: 'formerly NotebookLM' },
  { old: 'Desygner Free', name: 'automo designer', was: 'formerly Desygner', slug: 'desygner-free' },
  // A new product for new sign-ups; Toggl Track goes on for existing users.
  { old: 'Toggl Track Free', name: 'Toggl Free', was: 'Toggl Track is for existing users only', slug: 'toggl-track-free' },
];

/* Other spellings of a name the directory uses, so they stay one product. */
export const OTHER_NAMES = [
  { old: 'Adobe Express', name: 'Adobe Express Free' },
  { old: 'RSS.com', name: 'RSS.com Free' },
  { old: 'Duix.Avatar', name: 'DUIX Avatar' },
];

const key = (name) => name.trim().toLowerCase();
const byOld = new Map([...RENAMED_PICKS, ...OTHER_NAMES].map((r) => [key(r.old), r.name]));
// "Desygner" and "Toggl Track" without the word Free are the same old names.
for (const r of RENAMED_PICKS) byOld.set(key(r.old).replace(/ free$/, ''), r.name);
const byName = new Map(RENAMED_PICKS.map((r) => [key(r.name), r]));

/* The name to use instead of an old one, or null. */
export const newNameFor = (name) => (typeof name === 'string' ? byOld.get(key(name)) ?? null : null);

/* What to print next to a renamed pick's name, or null. */
export const formerName = (name) => byName.get(key(name))?.was ?? null;

export const keptSlug = (name) => byName.get(key(name))?.slug ?? null;
