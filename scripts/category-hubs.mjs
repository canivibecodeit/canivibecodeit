/* Prints how each category hub stands against its rules (lib/category-hub.js)
   and the day it would drop back to the plain list if nothing is re-checked.
   Run: node scripts/category-hubs.mjs [YYYY-MM-DD] */
import { allHubs, hubDifference, hubProblems, hubText } from '../src/lib/category-hub.js';

const DAY = 86_400_000;
const start = process.argv[2] ? Date.parse(`${process.argv[2]}T12:00:00Z`) : Date.now();
const failing = (now) => {
  const hubs = allHubs({ now });
  return new Map(hubs.map((h) => [h.cat, hubProblems(h, hubs)]));
};

const hubs = allHubs({ now: start });
const lapse = new Map();
for (let d = 0; d <= 400 && lapse.size < hubs.length; d++) {
  for (const [cat, bad] of failing(start + d * DAY)) {
    if (bad.length && !lapse.has(cat)) lapse.set(cat, new Date(start + d * DAY).toISOString().slice(0, 10));
  }
}

for (const h of hubs) {
  const bad = hubProblems(h, hubs);
  const { own, similarity } = hubDifference(h, hubs);
  console.log(
    [
      h.cat,
      h.title,
      `${h.sections.length} groups`,
      `${h.counts.picks} picks`,
      `${hubText(h).split(/\s+/).length} words`,
      `${own} own`,
      `${Math.round(similarity * 100)}% shared`,
      bad.length ? `FAILS: ${bad.join('; ')}` : 'passes',
      `lapses ${lapse.get(h.cat) ?? 'later than 400 days'}`,
    ].join(' | ')
  );
  for (const ref of h.missing) console.log(`    not shown: ${ref.join(' vs ')}`);
}
