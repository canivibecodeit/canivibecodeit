/* Every app entry is a PR, so the schema check has to be the reviewer that never
   gets tired. Run with `npm run validate`. The per-entry rules live in
   src/lib/validate-app.js (shared with the submission pipeline); this script
   adds the file-level check the API caller can't have: slug matches filename. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { validateApp, validateDirectory } from '../src/lib/validate-app.js';
import { PLAN_TABLES_SINCE } from '../src/lib/compare.js';
import { checkAgainstTables, pairWarnings, validatePair } from '../src/lib/validate-compare.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = process.env.APPS_DIR || path.join(root, 'data/apps');

const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const problems = [];
const apps = [];

for (const file of files) {
  const bad = (msg) => problems.push(`${file}: ${msg}`);
  let app;
  try {
    app = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  } catch (err) {
    bad(`invalid JSON — ${err.message}`);
    continue;
  }

  if (app.slug !== path.basename(file, '.json')) {
    bad(`slug "${app.slug}" does not match the filename`);
  }
  validateApp(app).forEach(bad);
  apps.push(app);
}

// Cross-file references (competitorSlugs must name real apps).
validateDirectory(apps).forEach((p) => problems.push(p));

// Comparison pages: data/compare/<a>-vs-<b>.json.
const compareDir = process.env.COMPARE_DIR || path.join(root, 'data/compare');
const slugs = new Set(apps.map((a) => a?.slug));
const warnings = [];
const pairFiles = existsSync(compareDir) ? readdirSync(compareDir).filter((f) => f.endsWith('.json')) : [];
for (const file of pairFiles) {
  try {
    const pair = JSON.parse(readFileSync(path.join(compareDir, file), 'utf8'));
    const found = validatePair(pair, { file, slugs });
    if (!found.length && pair.reviewedOn && !pair.removedOn) {
      const pricing = [pair.a, pair.b].map((s) => apps.find((a) => a.slug === s).pricing ?? {});
      const days = pricing.map((p) => p.tiersCheckedOn ?? '').sort();
      // With an older table the page is off, and its text belongs to the next one.
      if (days[0] >= PLAN_TABLES_SINCE) {
        found.push(...checkAgainstTables(pair, { a: pricing[0], b: pricing[1] }));
        pairWarnings(pair, days[0]).forEach((w) => warnings.push(`compare/${file}: ${w}`));
      } else warnings.push(`compare/${file}: reviewed, but the page is off until both plan tables are checked again`);
    }
    found.forEach((p) => problems.push(`compare/${file}: ${p}`));
  } catch (err) {
    problems.push(`compare/${file}: invalid JSON — ${err.message}`);
  }
}

if (warnings.length) {
  console.warn(`! ${warnings.length} warning(s):\n`);
  warnings.forEach((w) => console.warn(`  ${w}`));
}

if (problems.length) {
  console.error(`✗ ${problems.length} problem(s) in ${files.length} app files and ${pairFiles.length} comparison files:\n`);
  problems.forEach((p) => console.error(`  ${p}`));
  process.exit(1);
}

console.log(`✓ ${files.length} app files and ${pairFiles.length} comparison files pass`);
