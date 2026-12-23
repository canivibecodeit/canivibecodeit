/* The review state of the comparison pages (CONTRIBUTING.md, "Comparison pages").
     node scripts/compare-review.mjs                 which pairs are live, off, or need a new look
     node scripts/compare-review.mjs sign <a>-vs-<b> after reading a pair next to both plan
                                                     tables: writes the day and their fingerprints
     node scripts/compare-review.mjs live            after a deploy: writes `liveSince` on the
                                                     pages that are online
   Only `sign` says that somebody read the text; nothing calls it by itself. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { allApps, getApp } from '../src/lib/apps.js';
import { allPairs, changedTables, isLive, pairSlug, tablePrint } from '../src/lib/compare.js';
import { checkAgainstTables, reviewState, validatePair } from '../src/lib/validate-compare.js';

const dir = process.env.COMPARE_DIR || path.resolve('data/compare');
const today = new Date().toISOString().slice(0, 10);
const slugs = new Set(allApps().map((a) => a.slug));
const [command, ...args] = process.argv.slice(2);

// The keys in the order of the other files: names, review, then the text.
const save = (pair, over) => {
  const { a, b, names, reviewedOn, reviewedTables, liveSince, removedOn, ...text } = { ...pair, ...over };
  writeFileSync(path.join(dir, `${pairSlug(pair)}.json`), `${JSON.stringify({ a, b, names, reviewedOn, reviewedTables, liveSince, removedOn, ...text }, null, 2)}\n`);
};

if (command === 'sign') {
  if (!args.length) throw new Error('name the pairs you read: sign <a>-vs-<b> ...');
  for (const slug of args) {
    const pair = allPairs().find((p) => pairSlug(p) === slug);
    if (!pair) throw new Error(`there is no pair ${slug}`);
    const pricing = { a: getApp(pair.a).pricing, b: getApp(pair.b).pricing };
    const signed = { ...pair, reviewedOn: today, reviewedTables: { a: tablePrint(pricing.a), b: tablePrint(pricing.b) } };
    const problems = [...validatePair(signed, { file: `${slug}.json`, slugs }), ...checkAgainstTables(signed, pricing)];
    if (!isLive(signed)) problems.push('the page would still be off: see "A page exists only when" in CONTRIBUTING.md');
    if (problems.length) {
      console.error(`✗ ${slug} not signed:\n  ${problems.join('\n  ')}`);
      process.exitCode = 1;
      continue;
    }
    save(pair, signed);
    console.log(`✓ ${slug} signed on ${today}`);
  }
} else if (command === 'live') {
  // A page that shows a changed table without having been live is not online.
  for (const pair of allPairs().filter((p) => !p.liveSince && isLive(p) && !changedTables(p).length)) {
    save(pair, { liveSince: today });
    console.log(`✓ ${pairSlug(pair)} live since ${today}`);
  }
} else {
  const groups = { 'needs a new look': [], live: [], 'reviewed, but off': [], 'not reviewed': [], removed: [] };
  for (const pair of allPairs()) {
    const { live, changed = [] } = reviewState(pair, getApp);
    const key = pair.removedOn ? 'removed' : !pair.reviewedOn ? 'not reviewed' : changed.length ? 'needs a new look' : live ? 'live' : 'reviewed, but off';
    groups[key].push(`${pairSlug(pair)}${changed.length ? `: ${changed.join(', ')} changed since ${pair.reviewedOn}${live ? '; the page is up' : '; the page is off'}` : ''}`);
  }
  for (const [name, list] of Object.entries(groups)) if (list.length) console.log(`${name} (${list.length})\n  ${list.join('\n  ')}`);
}
