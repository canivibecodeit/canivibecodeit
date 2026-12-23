import { allApps, alternativesSitemapApps, productsSitemap, categoriesInUse, moatsInUse } from '../lib/apps.js';
import { buildGamesLive, buildsLive, challengeLive, studiesLive } from '../lib/flags.js';
import { winnersAnnounced } from '../lib/buildgames-results.js';
import { SHOWCASE_MODELS } from '../lib/models.js';
import { STUDIES } from '../lib/studies.js';
import { categoryHub, isUnlistedCategory } from '../lib/category-hub.js';
import { livePairs, pairLastChecked, pairPath } from '../lib/compare.js';
import { alternativesLastChecked, appLastChecked, newestDay } from '../lib/freshness.js';
import { lastChecked as dataLastChecked } from '../lib/open-data.js';
import { lastChecked as vibeToolsLastChecked } from '../lib/vibe-tools.js';

export async function GET() {
  const base = 'https://canivibecodeit.com';
  const altPages = alternativesSitemapApps();
  const pairs = livePairs();
  const cats = categoriesInUse().filter((c) => !isUnlistedCategory(c.slug));
  const urls = [
    ...(challengeLive() ? [`${base}/challenge`] : []),
    `${base}/`,
    ...allApps().map((a) => `${base}/${a.slug}`),
    ...altPages.map((a) => `${base}/${a.slug}/alternatives`),
    ...(altPages.length > 0 ? [`${base}/alternatives`] : []),
    ...pairs.map((p) => `${base}${pairPath(p)}`),
    ...(pairs.length > 0 ? [`${base}/compare`] : []),
    ...productsSitemap().map((p) => `${base}/alternative/${p.slug}`),
    ...cats.map((c) => `${base}/category/${c.slug}`),
    `${base}/categories`,
    ...moatsInUse().map((m) => `${base}/moat/${m.tag}`),
    `${base}/moats`,
    `${base}/moats/abc`,
    `${base}/stats`,
    `${base}/data`,
    `${base}/submit`,
    `${base}/newsletter`,
    `${base}/best-vibe-coding-tools`,
    `${base}/vibecode-this-site`,
    ...(buildsLive() ? [`${base}/built-with`, ...SHOWCASE_MODELS.map((m) => `${base}/built-with/${m.slug}`)] : []),
    ...(studiesLive() ? [`${base}/studies`, ...STUDIES.map((s) => `${base}/studies/${s.slug}`)] : []),
    ...(buildGamesLive() && winnersAnnounced() ? [`${base}/thebuildgames/results`] : []),
  ];
  // lastmod: studies from their publish date; app, alternatives, category
  // hub and vibe coding tools pages from the newest real check in the data they show, never the
  // build time. No date, no lastmod.
  const lastmod = new Map(
    studiesLive() ? STUDIES.filter((s) => s.publishedAt).map((s) => [`${base}/studies/${s.slug}`, s.publishedAt]) : []
  );
  for (const a of allApps()) {
    const d = appLastChecked(a);
    if (d) lastmod.set(`${base}/${a.slug}`, d);
  }
  for (const a of altPages) {
    const d = alternativesLastChecked(a);
    if (d) lastmod.set(`${base}/${a.slug}/alternatives`, d);
  }
  for (const c of cats) {
    const d = categoryHub(c.slug)?.lastChecked;
    if (d) lastmod.set(`${base}/category/${c.slug}`, d);
  }
  lastmod.set(`${base}/data`, dataLastChecked());
  if (vibeToolsLastChecked()) lastmod.set(`${base}/best-vibe-coding-tools`, vibeToolsLastChecked());

  // Comparison pages from their answers and plan tables; the list from its
  // newest page.
  for (const p of pairs) {
    const d = pairLastChecked(p);
    if (d) lastmod.set(`${base}${pairPath(p)}`, d);
  }
  const newest = newestDay(pairs.map((p) => pairLastChecked(p)));
  if (newest) lastmod.set(`${base}/compare`, newest);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc>${lastmod.has(u) ? `<lastmod>${lastmod.get(u)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml' },
  });
}
