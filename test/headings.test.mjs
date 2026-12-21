/* Category titles (lib/category-titles.js) and the h1 on category pages and
   hubs. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { appsByCategory, categoriesInUse, categoryPhrase } from '../src/lib/apps.js';
import { categoryListDescription, categoryListTitle } from '../src/lib/category-titles.js';

test('category titles describe the list: paid apps, ranked, a verdict each', () => {
  const apps = [
    { name: 'A', verdict: 'no' },
    { name: 'B', verdict: 'kinda' },
    { name: 'C', verdict: 'no' },
    { name: 'D', verdict: 'no' },
    { name: 'E', verdict: 'no' },
  ];
  assert.equal(categoryListTitle(apps, 'seo & marketing tools'), '5 paid seo & marketing tools ranked: which ones AI can replace');
  assert.equal(
    categoryListDescription(apps, 'seo & marketing tools'),
    '5 paid seo & marketing tools ranked by how many people replaced them, with a verdict on each: 1 KINDA, 4 NOT REALLY. A, B, C, D and more.'
  );
  assert.equal(
    categoryListDescription(apps.slice(0, 3), 'x tools'),
    '3 paid x tools ranked by how many people replaced them, with a verdict on each: 1 KINDA, 2 NOT REALLY. A, B and C.'
  );
  for (const c of categoriesInUse()) {
    const list = appsByCategory(c.slug);
    if (list.length < 3) continue;
    const t = categoryListTitle(list, categoryPhrase(c.slug));
    const d = categoryListDescription(list, categoryPhrase(c.slug));
    assert.doesNotMatch(t + d, /free & open source|open source picks/);
    const total = ['YES', 'KINDA', 'NOT REALLY']
      .map((w) => Number(d.match(new RegExp(`(\\d+) ${w}[,.]`))?.[1] ?? 0))
      .reduce((x, y) => x + y, 0);
    assert.equal(total, list.length, `${c.slug}: verdict counts add up`);
  }
});

test('hubs and category pages carry one h1, the existing main heading', () => {
  const pages = [
    'src/pages/category/[cat].astro',
    'src/pages/alternatives.astro',
    'src/pages/categories.astro',
    'src/pages/moats.astro',
    'src/pages/moat/[tag].astro',
    'src/pages/studies/index.astro',
  ];
  for (const p of pages) {
    const src = readFileSync(p, 'utf8');
    assert.equal(src.match(/<h1[\s>]/g)?.length, 1, `${p}: one h1`);
    assert.match(src, /<div class="list-head"[^>]*>\s*<h1>/, `${p}: the list head is the h1`);
  }
  // Same look as the h2 it replaces.
  assert.match(readFileSync('src/styles/global.css', 'utf8'), /\.list-head h1,\s*\.list-head h2 \{\s*font-size: 32px;/);
  // The game page: the lockup is the h1; elsewhere it stays a div.
  assert.match(readFileSync('src/pages/thebuildgames/index.astro', 'utf8'), /<BuildGamesLogo class="bg-logo" as="h1" \/>/);
  assert.match(readFileSync('src/pages/thebuildgames/results.astro', 'utf8'), /<BuildGamesLogo class="bgr-logo" \/>/);
});

test('category phrases keep the acronyms their label writes in capitals', () => {
  assert.equal(categoryPhrase('ai-writing'), 'AI writing tools');
  assert.equal(categoryPhrase('seo-marketing'), 'SEO & marketing tools');
  assert.equal(categoryPhrase('rss-research'), 'RSS & research tools');
  assert.equal(categoryPhrase('ai-search'), 'AI search tools');
  assert.equal(categoryPhrase('voice-ai'), 'voice AI tools');
  assert.equal(categoryPhrase('ai-audio'), 'AI audio tools');
  assert.equal(categoryPhrase('dev-tools'), 'dev tools');
  for (const c of categoriesInUse()) {
    const phrase = categoryPhrase(c.slug);
    assert.doesNotMatch(phrase, /\b(ai|seo|rss|crm|hr|pdf|qr)\b/, `${c.slug}: ${phrase}`);
  }
});
