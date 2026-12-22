/* Every app entry is a PR, so the schema check has to be the reviewer that never
   gets tired. Run with `npm run validate`. The per-entry rules live in
   src/lib/validate-app.js (shared with the submission pipeline); this script
   adds the file-level check the API caller can't have: slug matches filename. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { validateApp, validateDirectory } from '../src/lib/validate-app.js';
import { validatePair } from '../src/lib/validate-compare.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = path.join(root, 'data/apps');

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
const compareDir = path.join(root, 'data/compare');
const slugs = new Set(apps.map((a) => a?.slug));
const pairFiles = existsSync(compareDir) ? readdirSync(compareDir).filter((f) => f.endsWith('.json')) : [];
for (const file of pairFiles) {
  try {
    validatePair(JSON.parse(readFileSync(path.join(compareDir, file), 'utf8')), { file, slugs }).forEach((p) => problems.push(`compare/${file}: ${p}`));
  } catch (err) {
    problems.push(`compare/${file}: invalid JSON — ${err.message}`);
  }
}

if (problems.length) {
  console.error(`✗ ${problems.length} problem(s) in ${files.length} app files and ${pairFiles.length} comparison files:\n`);
  problems.forEach((p) => console.error(`  ${p}`));
  process.exit(1);
}

console.log(`✓ ${files.length} app files and ${pairFiles.length} comparison files pass`);
