import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { keptSlug } from './renamed-picks.js';

// Resolved from the working directory (the project root in dev and under
// systemd), because import.meta.url points inside dist/ after the build.
const DATA_DIR = process.env.APPS_DIR || path.resolve('data/apps');

export const CATEGORIES = {
  'meeting-notes': { label: 'Meeting notes', emoji: '🎙️' },
  'voice-dictation': { label: 'Dictation', emoji: '🗣️' },
  'testimonials': { label: 'Testimonials', emoji: '💬' },
  'og-images': { label: 'OG images', emoji: '🏞️' },
  'website-builder': { label: 'Website builders', emoji: '🧱' },
  'analytics': { label: 'Analytics', emoji: '📊' },
  'scheduling': { label: 'Scheduling', emoji: '📅' },
  'social-media': { label: 'Social media', emoji: '🐦' },
  'design': { label: 'Design', emoji: '🎨' },
  'finance-accounting': { label: 'Finance & accounting', emoji: '🧾' },
  'tasks-calendar': { label: 'Tasks & calendar', emoji: '🗓️' },
  'ai-writing': { label: 'AI writing', emoji: '✍️' },
  'dev-tools': { label: 'Dev tools', emoji: '🛠️' },
  'automation': { label: 'Automation', emoji: '🤖' },
  'seo-marketing': { label: 'SEO & marketing', emoji: '📈' },
  'audio-video': { label: 'Audio & video', emoji: '🎬' },
  'notes-knowledge': { label: 'Notes & knowledge', emoji: '🧠' },
  'security': { label: 'Security', emoji: '🔐' },
  'ai-assistant': { label: 'AI assistants', emoji: '✨' },
  'forms': { label: 'Forms', emoji: '📝' },
  'no-code-apps': { label: 'No-code apps', emoji: '🧩' },
  'newsletter': { label: 'Newsletters', emoji: '📮' },
  'creator-commerce': { label: 'Creator commerce', emoji: '🛍️' },
  'personal-finance': { label: 'Personal finance', emoji: '💰' },
  'screen-recording': { label: 'Screen recording', emoji: '📹' },
  'rss-research': { label: 'RSS & research', emoji: '📡' },
  'presentations': { label: 'Presentations', emoji: '🖥️' },
  'hosting': { label: 'Hosting', emoji: '☁️' },
  'community': { label: 'Community', emoji: '👥' },
  'read-it-later': { label: 'Read it later', emoji: '🔖' },
  'bookmarks': { label: 'Bookmarks', emoji: '📌' },
  'tasks': { label: 'Tasks', emoji: '✅' },
  'productivity-utilities': { label: 'Productivity utilities', emoji: '⚙️' },
  'email': { label: 'Email', emoji: '📬' },
  'whiteboard': { label: 'Whiteboards', emoji: '🧑‍🏫' },
  'diagrams': { label: 'Diagrams', emoji: '📐' },
  'ai-image': { label: 'AI images', emoji: '🎆' },
  'ai-video': { label: 'AI video', emoji: '🎞️' },
  'ai-audio': { label: 'AI audio', emoji: '🎧' },
  'ai-search': { label: 'AI search', emoji: '🔍' },
  'databases': { label: 'Databases', emoji: '🗄️' },
  'commerce': { label: 'Commerce', emoji: '🛒' },
  'audio': { label: 'Music & audio', emoji: '🎵' },
  'career': { label: 'Career', emoji: '💼' },
  'cloud-storage': { label: 'Cloud storage', emoji: '💾' },
  'crm': { label: 'CRM', emoji: '🤝' },
  'customer-support': { label: 'Customer support', emoji: '🛟' },
  'documents': { label: 'Documents & PDFs', emoji: '📄' },
  'education': { label: 'Education', emoji: '🎓' },
  'generative-media': { label: 'Generative media', emoji: '🪄' },
  'home': { label: 'Home', emoji: '🏠' },
  'hr': { label: 'HR', emoji: '🧑‍💼' },
  'legal': { label: 'Legal', emoji: '⚖️' },
  'localization': { label: 'Localization', emoji: '🌍' },
  'monitoring': { label: 'Monitoring', emoji: '📟' },
  'photo-editing': { label: 'Photo editing', emoji: '📷' },
  'podcasting': { label: 'Podcasting', emoji: '🎤' },
  'project-management': { label: 'Project management', emoji: '🗂️' },
  'reading': { label: 'Reading', emoji: '📖' },
  'sales-outreach': { label: 'Sales outreach', emoji: '📤' },
  'time-tracking': { label: 'Time tracking', emoji: '⏳' },
  'travel': { label: 'Travel', emoji: '✈️' },
  'user-research': { label: 'User research', emoji: '🔬' },
  'video-conferencing': { label: 'Video calls', emoji: '📞' },
  'voice-ai': { label: 'Voice AI', emoji: '🔊' },
  'wellness': { label: 'Wellness', emoji: '🧘' },
  'writing-assistant': { label: 'Writing tools', emoji: '🖋️' },
};

// Why the original survives, structurally. 1–3 per app; the label is what the
// site renders. Single source of truth for rendering and the validator.
export const MOAT_TAGS = {
  'network-effects': 'network effects',
  'marketplace-liquidity': 'marketplace liquidity',
  'proprietary-data': 'proprietary data',
  'proprietary-models': 'proprietary models',
  'switching-costs': 'switching costs',
  'integrations': 'integrations',
  'compliance-regulatory': 'compliance & regulation',
  'brand-trust': 'brand & trust',
  'scale-infra': 'infrastructure scale',
  'hardware': 'hardware',
  'collaboration': 'collaboration',
  'content-rights': 'content & rights',
  'execution-polish': 'execution polish',
};

// Category-page title phrase (lib/category-titles.js: "{N} paid {phrase}
// ranked: …"). Head nouns are measured, not guessed: the right one is category-
// specific and the wrong one costs an
// order of magnitude, so: phrases with measured volume are marked, labels that
// already read as plural nouns stand alone, and everything else defaults to
// "<label> tools" until a per-category volume pull replaces the guess.
const CATEGORY_PHRASES = {
  'notes-knowledge': 'note taking apps', // measured: "app" beats "tools" 20x
  'dev-tools': 'dev tools',
  'writing-assistant': 'writing tools',
  'website-builder': 'website builders',
  'databases': 'databases',
  'ai-assistant': 'AI assistants',
  'productivity-utilities': 'productivity utilities',
  'forms': 'form builders',
  'newsletter': 'newsletter software',
  'testimonials': 'testimonial tools',
  'whiteboard': 'whiteboard software',
  'diagrams': 'diagramming software',
  'presentations': 'presentation software',
  'documents': 'document & PDF tools',
  'tasks': 'to-do list apps',
  'tasks-calendar': 'tasks & calendar apps',
  'ai-image': 'AI image generators',
  'ai-video': 'AI video generators',
  'meeting-notes': 'AI meeting note takers',
  'finance-accounting': 'accounting & finance software',
  'no-code-apps': 'no-code app builders',
  'personal-finance': 'personal finance software',
  'screen-recording': 'screen recording software',
  'hosting': 'hosting platforms',
  'community': 'community platforms',
  'read-it-later': 'read it later apps',
  'email': 'email apps',
  'cloud-storage': 'cloud storage apps',
  'crm': 'CRM software',
  'photo-editing': 'photo editing software',
  'reading': 'reading apps',
  'time-tracking': 'time tracking software',
  'travel': 'travel apps',
  'video-conferencing': 'video conferencing software',
  'wellness': 'wellness apps',
  'social-media': 'social media apps',
  'automation': 'automation software',
  'design': 'design software',
  'scheduling': 'scheduling software',
  'customer-support': 'customer support software',
  'sales-outreach': 'sales outreach software',
  'project-management': 'project management software',
  'podcasting': 'podcasting software',
  'legal': 'legal software',
  'hr': 'HR software',
  'monitoring': 'monitoring software',
  'voice-dictation': 'dictation software',
  'audio': 'music & audio apps',
};

export function categoryPhrase(slug) {
  const meta = CATEGORIES[slug];
  if (!meta) return null;
  // Lower case, except words the label writes in capitals (AI, SEO, RSS).
  const label = meta.label
    .split(' ')
    .map((w) => (/^[A-Z0-9]{2,}$/.test(w) ? w : w.toLowerCase()))
    .join(' ');
  return CATEGORY_PHRASES[slug] ?? `${label} tools`;
}

// One icon per moat tag, the way categories have one. No per-tag colours —
// colour on this site means verdict.
export const MOAT_TAG_EMOJI = {
  'network-effects': '🕸️',
  'marketplace-liquidity': '🏪',
  'proprietary-data': '💎',
  'proprietary-models': '🧠',
  'switching-costs': '⛓️',
  'integrations': '🔌',
  'compliance-regulatory': '🏛️',
  'brand-trust': '🛡️',
  'scale-infra': '🏗️',
  'hardware': '🔩',
  'collaboration': '👥',
  'content-rights': '🎟️',
  'execution-polish': '💅',
};

// What the tag means, in one line. Adapted from the definitions in
// CONTRIBUTING.md, which stay the contributor-facing source.
export const MOAT_TAG_DESCS = {
  'network-effects': "It's better because other people are already on it: graphs, communities, audiences.",
  'marketplace-liquidity': 'Two sides that need each other, and both of them showed up.',
  'proprietary-data': "Data you can't rebuild: indexes, crawls, live feeds, archives, maps.",
  'proprietary-models': 'Custom-trained or frontier models, plus the compute and inference behind them.',
  'switching-costs': 'Your own accumulated history, config and habits make leaving painful.',
  'integrations': 'Connector breadth, and the endless upkeep that keeps every connector working.',
  'compliance-regulatory': 'Regulated ground: licensing, payroll, tax, KYC, HIPAA, real legal exposure.',
  'brand-trust': "People pay because it's this vendor, and nobody got fired for that.",
  'scale-infra': "Infrastructure one person can't match: global hosting, deliverability, uptime, media pipelines.",
  'hardware': "Physical devices, or data only the vendor's hardware produces.",
  'collaboration': 'It only pays off once the whole team is in it: shared editing, presence, permissions.',
  'content-rights': 'Licensed content, media rights, curriculum, template and asset libraries.',
  'execution-polish': 'Polish, reliability, sync quality, import fidelity: execution, not structure.',
};


export const VERDICTS = {
  yes: { label: 'YES', sub: 'one-shottable', color: 'yes' },
  kinda: { label: 'KINDA', sub: 'weekend project', color: 'kinda' },
  no: { label: 'NOT REALLY', sub: "don't bother", color: 'no' },
};

// One repository, one set of numbers. The same free product stands in many app
// files and each entry is re-read on its own day, so the stored stars and commit
// months drift apart. Every entry shows the pair of the entry checked last,
// both numbers from that one entry, never the higher one for its own sake. A
// date can be renewed without a new reading, so entries of the same day are
// told apart by the later commit month (it can only come from a later
// reading), then by file name. The files keep what they say.
const repoKey = (url) => url.toLowerCase().replace(/\/+$/, '').replace(/\.git$/, '');

export function shareRepoNumbers(apps) {
  const newest = new Map();
  const entries = apps.flatMap((app) => (app.alternatives ?? []).filter((a) => a.repo).map((alt) => ({ slug: app.slug, alt })));
  const later = (a, b) =>
    (a.alt.checkedOn ?? '').localeCompare(b.alt.checkedOn ?? '') ||
    (a.alt.lastCommit ?? '').localeCompare(b.alt.lastCommit ?? '') ||
    b.slug.localeCompare(a.slug);
  for (const e of entries) {
    const key = repoKey(e.alt.repo);
    if (!newest.has(key) || later(e, newest.get(key)) > 0) newest.set(key, e);
  }
  const numbers = new Map([...newest].map(([key, { alt }]) => [key, { stars: alt.stars ?? null, lastCommit: alt.lastCommit ?? null }]));
  for (const { alt } of entries) Object.assign(alt, numbers.get(repoKey(alt.repo)));
  return apps;
}

/* A free pick whose vendor has set a closing day (closesOn) is listed, last
   and with the date, until the end of that day (UTC), then never again. */
const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export const isOpenPick = (alt, now) => typeof alt.closesOn !== 'string' || today(now) <= alt.closesOn;

export function dropClosedPicks(apps, now) {
  for (const app of apps) if (app.alternatives) app.alternatives = app.alternatives.filter((a) => isOpenPick(a, now));
  return apps;
}

let cache;
// The first closing day among the listed picks: once it is over, a running
// server reads the entries again without the pick.
let nextClosing = null;

export function allApps() {
  if (cache && nextClosing && today() > nextClosing) cache = productCache = productLinkCache = productLicenses = undefined;
  if (!cache) {
    cache = dropClosedPicks(shareRepoNumbers(readdirSync(DATA_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const app = JSON.parse(readFileSync(path.join(DATA_DIR, f), 'utf8'));
        if (app.slug !== path.basename(f, '.json')) {
          throw new Error(`slug "${app.slug}" does not match filename ${f}`);
        }
        return app;
      })));
    nextClosing = cache.flatMap((a) => a.alternatives ?? []).map((a) => a.closesOn).filter(Boolean).sort()[0] ?? null;
  }
  return cache;
}

export function getApp(slug) {
  return allApps().find((a) => a.slug === slug);
}

export function appsByCategory(cat) {
  return allApps().filter((a) => a.category === cat);
}

export function categoriesInUse() {
  const counts = new Map();
  for (const a of allApps()) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
  return Object.entries(CATEGORIES)
    .filter(([slug]) => counts.has(slug))
    .map(([slug, meta]) => ({ slug, ...meta, count: counts.get(slug) }));
}

export function appsByMoat(tag) {
  return allApps().filter((a) => (a.moatTags ?? []).includes(tag));
}

export function moatsInUse() {
  const counts = new Map();
  for (const a of allApps()) {
    for (const t of a.moatTags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return Object.entries(MOAT_TAGS)
    .filter(([tag]) => counts.has(tag))
    .map(([tag, label]) => ({ tag, label, emoji: MOAT_TAG_EMOJI[tag], count: counts.get(tag) }))
    .sort((a, b) => b.count - a.count);
}

export function topCategories(n = 11) {
  return categoriesInUse()
    .sort((a, b) => b.count - a.count)
    .slice(0, n);
}

// 3 related apps: the sheet's curated relatedSlugs first, then same category,
// then the best other YES apps by votes.
export function relatedApps(app, votes) {
  const rest = allApps().filter((a) => a.slug !== app.slug);
  const curated = (app.relatedSlugs ?? [])
    .map((s) => rest.find((a) => a.slug === s))
    .filter(Boolean);
  const same = rest.filter(
    (a) => a.category === app.category && !curated.includes(a)
  );
  const others = rest
    .filter((a) => a.category !== app.category && a.verdict === 'yes' && !curated.includes(a))
    .sort((a, b) => (votes?.(b.slug) ?? 0) - (votes?.(a.slug) ?? 0));
  return [...curated, ...same, ...others].slice(0, 3);
}

// A dollar amount as text, the one way every price is printed: whole dollars
// as they are, two decimals as soon as there are cents (12.5 -> "12.50").
// `grouped` adds thousands separators.
export function formatUsd(amount, { grouped = false } = {}) {
  const cents = Math.round(amount * 100) / 100;
  const digits = Number.isInteger(cents) ? 0 : 2;
  return cents.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: grouped });
}

// A unit price in the price history ("$0.106 per CU-hour"): the vendor's own
// figure, so digits past the cents are printed, never rounded away. Monthly
// and yearly-per-month amounts use formatUsd: their long decimals come from
// dividing a yearly total by twelve.
export function formatUnitUsd(amount) {
  return Math.abs(Math.round(amount * 100) / 100 - amount) > 1e-9 ? String(amount) : formatUsd(amount);
}

// The product is gone (`discontinued` in CONTRIBUTING.md).
export const isGone = (app) => typeof app.discontinued === 'string';

// Still running, but no longer sold to new customers: its price is what
// existing customers pay, and it is never listed as a paid alternative.
export const isClosedToNew = (app) => !isGone(app) && typeof app.salesEndedOn === 'string';

// Alive, but the vendor now sells a different product under the name
// (productChangedOn): the page reviews the product as it was, its price is the
// last one we saw, and it is never listed as a paid alternative.
export const isRepurposed = (app) => !isGone(app) && typeof app.productChangedOn === 'string';

// Can a new customer buy it today and keep it? No for a product that is gone,
// no longer sold to new customers, replaced by another one, or about to close
// (closesOn). Only then does a page speak of a saving or list the app as a
// paid alternative.
export const isOnSale = (app) => !isGone(app) && !isClosedToNew(app) && !isRepurposed(app) && typeof app.closesOn !== 'string';

// Does the product the page describes have a price today?
export const hasLivePrice = (app) => !isGone(app) && !isRepurposed(app) && app.priceMonthly != null;

// The last price of a product that is gone or was replaced, with "about" when
// the vendor billed in another currency: "$24", "about $53".
export const lastPrice = (app, { grouped = false } = {}) => `${app.pricing?.convertedFrom ? 'about ' : ''}$${formatUsd(app.priceMonthly, { grouped })}`;

// An app's price as text, the one way pages print it: "$24/mo", in the past
// tense when the product is gone or no longer what the vendor sells ("was
// $24/mo", or "gone" when it is gone and never had a fixed price). A live app
// without a fixed price gets its words from priceText or listPrice
// (lib/plan-facts.js), which know how it is sold; `none` is other text for it
// (the preview images).
export function priceLabel(app, { grouped = false, none = null } = {}) {
  const price = app.priceMonthly != null ? `$${formatUsd(app.priceMonthly, { grouped })}/mo` : null;
  if (isGone(app)) return price ? `was ${lastPrice(app, { grouped })}/mo` : 'gone';
  if (isRepurposed(app)) return price ? `was ${lastPrice(app, { grouped })}/mo` : (none ?? 'no longer sold');
  return price ?? none ?? 'no fixed price';
}

// What a reader has to know about that price, printed right after it: who
// still pays it, or when it was last seen. Empty for every other app.
export function priceRemark(app) {
  if (app.priceMonthly == null) return '';
  if (isClosedToNew(app)) return ' for existing customers';
  if (isRepurposed(app) && app.pricing?.checkedOn) return `, last seen ${app.pricing.checkedOn}`;
  return '';
}

// The same in a list, where there is only room for two words.
export const listRemark = (app) => (app.priceMonthly != null && isClosedToNew(app) ? 'existing customers' : '');

// What the app costs a month today, for totals: nothing once it is gone.
export const monthlySpend = (app) => (hasLivePrice(app) ? app.priceMonthly : 0);

// The apps such a total is made of. A count printed next to the total is the
// length of this list.
export const appsWithSpend = (apps) => apps.filter((app) => monthlySpend(app) > 0);

// Twelve months of the monthly price, rounded to the cent (14.95 * 12 is
// 179.39999999999998 in floating point).
const yearlyPrice = (app) => (app.priceMonthly != null ? Math.round(app.priceMonthly * 1200) / 100 : null);

// What a reader saves a year by not buying the app. Null when a new customer
// cannot buy it, or when the app itself is free and only an extra costs money
// (paidExtra): every "you'd save" on the site depends on this.
export const yearlySaving = (app) => (isOnSale(app) && !app.paidExtra ? yearlyPrice(app) : null);

// The yearly figure as text: whole dollars, or cents when the monthly price
// has cents ("588", "179.40"). `grouped` adds thousands separators.
export function formatYearly(app, { grouped = false } = {}) {
  const y = yearlyPrice(app);
  if (y == null) return null;
  const digits = Number.isInteger(app.priceMonthly) ? 0 : 2;
  return y.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: grouped });
}

// The app's own free plan, when the curated list carries it (ownFreePlan). It
// is a fact about the app, shown as such, and never one of its alternatives.
export const ownFreePlanPick = (app) => (app.alternatives ?? []).find((a) => a.ownFreePlan) ?? null;

// Curated free/OSS alternatives, best first: stars decide where they exist,
// seeded order breaks ties and places the star-less free tools. A pick that does
// only a part of what the page reviews (partialFit) comes after the full fits,
// however many stars it has; one that is about to close (closesOn) comes last.
// The app's own free plan is left out, here and in every count of free picks.
// With `picksInOrder` the list keeps the order of the file instead of the stars.
export function sortedAlternatives(app) {
  return (app.alternatives ?? []).filter((a) => !a.ownFreePlan).sort(
    (a, b) =>
      (typeof a.closesOn === 'string') - (typeof b.closesOn === 'string') ||
      (a.partialFit === true) - (b.partialFit === true) ||
      (app.picksInOrder ? 0 : (b.stars ?? -1) - (a.stars ?? -1))
  );
}

// Apps that earn a dedicated /<slug>/alternatives page. Thin pages hurt SEO,
// so the bar is 3+ — below that the verdict-page section is the whole story.
// Counted on the whole curated list, so a page does not come and go with the
// ownFreePlan mark on one entry.
export const ALTERNATIVES_PAGE_MIN = 3;

// Apps whose bare name loses its Google SERP to the everyday word (granola is
// a cereal results page). Their alternatives titles say "{name} app" instead.
// Only list apps that LOSE the SERP; big brands (notion, linear) own theirs.
export const COMMON_NOUN_SLUGS = new Set(['granola', 'timing', 'tower', 'factory']);

// Dataset apps featured on /best-vibe-coding-tools; their pages link back to
// the page (two-way). Same slugs as src/data/vibe-tools.json (tested).
export const VIBE_CODING_TOOL_SLUGS = new Set([
  'cursor', 'windsurf', 'lovable', 'bolt-new', 'v0', 'replit',
  'github-copilot', 'devin', 'factory', 'softr',
]);

export function appsWithAlternativesPage() {
  return allApps().filter(
    (a) => (a.alternatives ?? []).length >= ALTERNATIVES_PAGE_MIN
  );
}

// What running the free thing actually costs you, per the seeding research.
export const SELF_HOST_LABELS = {
  hosted: 'they host it',
  'one-click': 'one-click install',
  docker: 'docker to self-host',
  ops: 'self-host, real ops',
};

// ---- the inverted axis: one free product → every paid app it replaces ----
// Grouped by slugified product NAME, because the same product shows up under
// URL variants across app files (frappe.io/erpnext vs erpnext.com, cryptpad.fr
// vs cryptpad.org). The one real name clash in the data (Titanium's OnyX mac
// utility vs onyx.app) is split by host below.
const PRODUCT_SLUG_BY_HOST = new Map([['www.onyx.app', 'onyx-app'], ['onyx.app', 'onyx-app']]);

// A product earns a page once it replaces 2+ paid apps; below that the app's
// own alternatives page already tells the whole story. The app whose own free
// plan the product is (ownFreePlan) does not count.
export const ALT_PRODUCT_PAGE_MIN = 2;

// Same product, one name, but no page of its own yet.
const NO_PAGE_YET = new Set(['rss-com-free', 'linkedgrow', 'outreachgenie-free']);

export function productSlug(name, url) {
  if (keptSlug(name)) return keptSlug(name);
  try {
    const host = new URL(url).hostname;
    if (PRODUCT_SLUG_BY_HOST.has(host)) return PRODUCT_SLUG_BY_HOST.get(host);
  } catch {}
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/* A facts block that holds nothing but the licence: the rest was not looked
   at, so nothing may be read into the missing fields. */
export const isLicenseOnly = (facts) => facts != null && facts.runs === undefined;

/* When the block was checked. A licence can be read again on its own day
   (licenseCheckedOn); the other facts keep the day they were checked. */
export const verifiedText = (f) =>
  `${isLicenseOnly(f) ? 'license' : 'facts'} verified ${f.checkedOn}${f.licenseCheckedOn ? ` · license verified ${f.licenseCheckedOn}` : ''}`;

/* What "free" means on the page of a product that is not open source: the free
   plan of a paid product (ownFreePlan), the free edition of one, which its name
   says, or a tool that is free as a whole. */
const FREE_EDITION = /\b(?:community edition|self-hosted)$/i;
export function freeKind(name, alts) {
  if (FREE_EDITION.test(name)) return 'edition';
  return alts.some((a) => a.ownFreePlan || a.facts?.ownFreePlan) ? 'plan' : null;
}

let productCache;

export function alternativeProducts() {
  allApps(); // empties the caches below when a pick has closed
  if (productCache) return productCache;
  const groups = new Map();
  for (const app of allApps()) {
    for (const alt of app.alternatives ?? []) {
      const slug = productSlug(alt.name, alt.url);
      if (!groups.has(slug)) groups.set(slug, []);
      groups.get(slug).push({ app, alt });
    }
  }
  const mode = (vals) => {
    const c = new Map();
    for (const v of vals) if (v != null) c.set(v, (c.get(v) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  productCache = [...groups.entries()]
    .map(([slug, entries]) => {
      const alts = entries.map((e) => e.alt);
      const repo = mode(alts.map((a) => a.repo));
      // the numbers belong to the repository the page links to
      const numbers = alts.find((a) => a.repo === repo && repo) ?? null;
      // one pairing per app (URL variants can put the same app in twice)
      const seen = new Set();
      const listed = entries
        .filter(({ app }) => !seen.has(app.slug) && seen.add(app.slug))
        .map(({ app, alt }) => ({ app, desc: pickText(alt), gapVsPaid: alt.facts?.gapVsPaid ?? null }))
        .sort((a, b) => (b.app.priceMonthly ?? 0) - (a.app.priceMonthly ?? 0));
      // a free plan does not replace the paid plans of its own product
      const ownApp = entries.find(({ alt }) => alt.ownFreePlan)?.app ?? null;
      const pairings = listed.filter(({ app }) => app !== ownApp);
      // apps a new customer cannot buy stay in the list but don't count as
      // money the product currently replaces
      const spendMonthly = Math.round(
        pairings.reduce((s, p) => s + (isOnSale(p.app) ? monthlySpend(p.app) : 0), 0)
      );
      const facts = alts
        .filter((a) => a.facts)
        .map((a) => a.facts)
        .sort((a, b) => isLicenseOnly(a) - isLicenseOnly(b) || (b.checkedOn ?? '').localeCompare(a.checkedOn ?? ''))[0] ?? null;
      const name = mode(alts.map((a) => a.name));
      return {
        slug,
        name,
        url: mode(alts.map((a) => a.url)),
        type: alts.some(isOpenSource) ? 'open-source' : 'free',
        freeKind: freeKind(name, alts),
        repo,
        stars: numbers?.stars ?? null,
        lastCommit: numbers?.lastCommit ?? null,
        platforms: [...new Set(alts.flatMap((a) => a.platforms ?? []))],
        selfHost: mode(alts.map((a) => a.selfHost)),
        checkedOn: alts.flatMap((a) => [a.checkedOn, a.facts?.checkedOn, a.facts?.licenseCheckedOn]).filter(Boolean).sort().at(-1),
        category: mode(listed.map((p) => p.app.category)),
        facts,
        closesOn: alts.map((a) => a.closesOn).filter(Boolean).sort()[0] ?? null,
        closesSource: alts.find((a) => a.closesSource)?.closesSource ?? null,
        pairings,
        ownApp,
        spendMonthly,
      };
    })
    .sort((a, b) => b.pairings.length - a.pairings.length || (b.stars ?? 0) - (a.stars ?? 0));
  return productCache;
}

export function productsWithPage() {
  return alternativeProducts().filter((p) => p.pairings.length >= ALT_PRODUCT_PAGE_MIN && !NO_PAGE_YET.has(p.slug));
}

export function getProduct(slug) {
  return alternativeProducts().find((p) => p.slug === slug);
}

// For the alt cards: link an entry to its product page when one exists.
let productLinkCache;
export function productPageLink(name, url) {
  allApps();
  if (!productLinkCache) {
    productLinkCache = new Map(productsWithPage().map((p) => [p.slug, p.pairings.length]));
  }
  const slug = productSlug(name, url);
  const count = productLinkCache.get(slug);
  return count ? { slug, count } : null;
}

/* A page for two apps that says the same about both (same description, same
   catch) adds nothing to the two app pages: it stays reachable, but is not
   indexed and not in the sitemap until the texts differ or a third app comes.
   Pages that were live before this rule stay as they are. */
const LIVE_SAME_TEXT_PAGES = new Set(['peergos', 'podlove-podcast-publisher', 'workout-cool']);
export function productPageIndexed(p) {
  if (p.pairings.length !== 2 || LIVE_SAME_TEXT_PAGES.has(p.slug)) return true;
  const [a, b] = p.pairings;
  return a.desc !== b.desc || a.gapVsPaid !== b.gapVsPaid;
}

export function productsSitemap() {
  return productsWithPage().filter(productPageIndexed);
}

// Where the free thing actually runs, for the verified fact block.
export const FACT_RUNS_LABELS = {
  local: 'on your machine',
  cloud: 'their cloud',
  both: 'your machine or their cloud',
  'self-hosted': 'your server',
};
// The same, with what the vendor's own hosting costs (facts.hosted): "their
// cloud" alone means the hosted plan is free.
const HOSTED_NOTES = { paid: ' (paid)', trial: ' (trial only)' };
/* The limits in `freePlan` are those of the vendor's hosting. On software that
   can also run on the reader's own machine the label has to say that, unless the
   entry is itself the free plan of a paid product, or the text names both. */
export const freePlanLabel = ({ runs, freePlan, ownFreePlan }) =>
  runs === 'both' && !ownFreePlan && !/\bin their cloud\b/.test(freePlan ?? '') ? 'free hosted plan' : 'free plan';

export function runsText({ runs, hosted }) {
  if (runs === undefined) return null;
  if (runs === 'both' && hosted === 'none') return 'your machine or your server';
  return FACT_RUNS_LABELS[runs] + (HOSTED_NOTES[hosted] ?? '');
}

// SPDX ids stay as-is; the LicenseRef- and -only/-or-later plumbing is noise
// to a reader deciding whether the thing is actually open.
export function formatLicense(license) {
  if (license == null) return null;
  if (license === 'proprietary-free') return 'proprietary, free';
  return license
    .replace(/^LicenseRef-/, '')
    .replace(/-only\b/g, '')
    .replace(/-or-later\b/g, '+')
    .replace(/(?<=[a-zA-Z])-(?=[A-Za-z][a-z])/g, ' ');
}

/* What a licence on record allows. A public repository under a licence that
   limits use (Commons Clause, BUSL, "sustainable use") is not open. Whether a
   pick counts as open source is isOpenSource() below. */
const OPEN_LICENSE = /\b(?:MIT|Apache-2\.0|[AL]?GPL(?:v[23])?\b|MPL-|BSD-|EPL-|EUPL-|OSL-|ISC|Unlicense|WTFPL|CC0)|\bpublic domain\b/;
const LIMITED_LICENSE = /LicenseRef|Commons Clause|^(?:FSL|BUSL|SSPL|Elastic|PolyForm)|\b(?:Community|Open WebUI) License\b/i;
export function licenseKind(license) {
  if (license == null) return null;
  if (license === 'proprietary-free') return 'closed';
  return OPEN_LICENSE.test(license) && !LIMITED_LICENSE.test(license) ? 'open' : 'limited';
}

/* The licence of a pick: its own record, else the one another app's page has
   for the same product when all of those agree. Null when nobody recorded it. */
let productLicenses;
export function pickLicense(pick) {
  if (pick.facts?.license) return pick.facts.license;
  if (!productLicenses) {
    productLicenses = new Map();
    for (const app of allApps()) {
      for (const alt of app.alternatives ?? []) {
        if (!alt.facts?.license) continue;
        const slug = productSlug(alt.name, alt.url);
        if (!productLicenses.has(slug)) productLicenses.set(slug, []);
        productLicenses.get(slug).push(alt.facts.license);
      }
    }
  }
  if (!pick.url) return null;
  const known = productLicenses.get(productSlug(pick.name, pick.url)) ?? [];
  return new Set(known.map(licenseKind)).size === 1 ? known[0] : null;
}

/* Both have to say so: the pick is typed "open-source", and the licence on
   record is an open one. A pick typed "free" never counts, whatever its licence
   line says (an audiobook in the public domain is no open-source software).
   Without any licence on record the hand-set type is all there is. */
export function isOpenSource(pick) {
  if (pick.type !== 'open-source') return false;
  const kind = licenseKind(pickLicense(pick));
  return kind == null || kind === 'open';
}

/* A free plan is no open-source product, but the code behind it may be open.
   A pick (and an app, for its own code) says so in `openCode`, never in its
   prose, so that the card and the answers cannot contradict each other:
   { license: "MIT" }                        all of it
   { part: "the plugin", license, closed }   only that part; `closed` names what is not
   The licence decides whether the code is open or only public. */
const plural = (words) => /\band\b|\bapps$/.test(words);
export const partIsOpen = (o, of = '') =>
  `${o.part}${of} ${plural(o.part) ? 'are' : 'is'} open source${o.license ? ` under ${o.license}` : ''}${o.closed ? `; ${o.closed} ${plural(o.closed) ? 'are' : 'is'} not` : ''}`;
export function openCodeText(o) {
  if (!o) return '';
  if (licenseKind(o.license) === 'limited') return `Hosted; its code is public under ${o.license}, which limits how it may be used.`;
  if (!o.part) return `Hosted; its code is open under ${o.license}.`;
  const text = `${partIsOpen(o)}.`;
  return o.closed ? text[0].toUpperCase() + text.slice(1) : `Hosted; ${text}`;
}
// A pick's text as its card prints it.
export const pickText = (pick) => (pick.openCode ? `${pick.desc} ${openCodeText(pick.openCode)}` : pick.desc);

/* priorArt projects whose public code is under a licence that limits use, as
   read in the repositories. Such a project is never called open source: its
   text gets the licence instead, and it never carries a "Yes". */
const LIMITED_REPOS = {
  'github.com/open-webui/open-webui': 'the Open WebUI License',
  'github.com/n8n-io/n8n': 'the Sustainable Use License',
  'github.com/nocodb/nocodb': 'the Sustainable Use License',
  'github.com/invoiceninja/invoiceninja': 'the Elastic License 2.0',
  'github.com/baptistearno/typebot.io': 'the Functional Source License',
  'github.com/tldraw/tldraw': 'the tldraw license',
  'github.com/akaunting/akaunting': 'the Business Source License',
  'github.com/zeroleaks/zeroleaks': 'the Functional Source License',
  'github.com/remotion-dev/remotion': 'the Remotion License',
  'github.com/elie222/inbox-zero': 'its AGPL-3.0 licence with commercial limits',
};
export const limitedLicense = (p) =>
  LIMITED_REPOS[(p.url ?? '').toLowerCase().replace(/^https?:\/\/(?:www\.)?|(?:\.git)?\/?$/g, '')] ?? null;
export const projectText = (p) =>
  limitedLicense(p) ? `${(p.desc ?? '').replace(/\.$/, '')}; ${limitedLicense(p)} limits how it may be used.` : p.desc;

// Sitemap stage 2 (2026-08-15): the launch staging (top 30 by editorial
// weight, decided 2026-08-06) is over; every alternatives page is listed.
export function alternativesSitemapApps() {
  return appsWithAlternativesPage();
}

export function formatStars(n) {
  if (n == null) return null;
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
}

// "2027-06-30" → "June 30, 2027", the way the notes on closing apps write it.
export const formatDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// "2026-07" → "jul 2026", for the activity signal on alternative cards.
export function formatMonth(ym) {
  if (!ym) return null;
  const [y, m] = ym.split('-').map(Number);
  const names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  return names[m - 1] ? `${names[m - 1]} ${y}` : ym;
}
