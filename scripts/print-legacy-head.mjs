/* Prints the alternatives pages that keep their previous title, H1 and
   description (lib/alt-page.js keepsLegacyHead), one slug per line.
   Run: node scripts/print-legacy-head.mjs [--count] */
import { appsWithAlternativesPage } from '../src/lib/apps.js';
import { keepsLegacyHead } from '../src/lib/alt-page.js';

const pages = appsWithAlternativesPage();
const kept = pages.filter(keepsLegacyHead).map((a) => a.slug).sort();
if (process.argv.includes('--count')) console.log(`${kept.length} of ${pages.length} alternatives pages`);
else console.log(kept.join('\n'));
