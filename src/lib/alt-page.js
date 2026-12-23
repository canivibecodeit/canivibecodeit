/* The /<slug>/alternatives page: names, picks and the head (title, H1,
   description), built from app data only. */
import { fitting } from './app-titles.js';
import { formatLicense, hasLivePrice, isOnSale, isOpenSource, pickLicense, priceLabel, priceRemark } from './apps.js';
import { LEGACY_HEAD_SLUGS, OPEN_SOURCE_HEAD_SLUGS } from './legacy-heads.js';
import { listNames, monthlyText, needsPriceClause, priceClause, priceSubject, priceText } from './plan-facts.js';

/* The name the page leads with: the app's searchName (the shorter name
   the product is commonly known by) when it has one, else its display name (first of a
   pair). The full product name still appears on the page. */
export function altSearchName(app) {
  return app.searchName ?? app.name.split(' / ')[0];
}

/* ---------- paid alternatives: other apps in the directory ---------- */

export const PAID_PICKS_MAX = 8;

// A paid pick has to be for sale: not gone, closed to new customers, closing or
// replaced by a different product.
const listed = (a) => a && isOnSale(a);

/* Is a paid pick the same product as one of the free picks ("Kumospace" next
   to "Kumospace Free")? Decided from names and websites, two ways:
   - the names are equal once the words for an edition are left out
     ("Cal.com Teams" / "Cal.com Free", "Umami Cloud" / "Umami");
   - both live on the same website and start with the same word ("Discord
     Nitro" / "Discord Free"), unless several apps in the directory share that
     website: Zoho Books and Zoho Invoice are two products. */
const EDITION_WORDS = new Set([
  'free', 'basic', 'starter', 'lite', 'core', 'community', 'edition', 'team', 'teams',
  'cloud', 'self', 'hosted', 'plus', 'pro', 'premium', 'professional',
]);
const nameWords = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
const productName = (name) => {
  const words = nameWords(name);
  return (words.some((w) => !EDITION_WORDS.has(w)) ? words.filter((w) => !EDITION_WORDS.has(w)) : words).join(' ');
};
const website = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};
const appWebsite = (a) => website(`https://${a.domain}`);

export function sameProduct(paidApp, freePick, apps) {
  if (paidApp.name.split(' / ').some((n) => productName(n) === productName(freePick.name))) return true;
  const site = appWebsite(paidApp);
  if (site == null || site !== website(freePick.url)) return false;
  if (nameWords(paidApp.name)[0] !== nameWords(freePick.name)[0]) return false;
  return !apps.some((a) => a.slug !== paidApp.slug && appWebsite(a) === site);
}

/* Up to PAID_PICKS_MAX direct rivals for the app's alternatives page: its
   competitorSlugs in their order when it has them, otherwise its
   relatedSlugs in the same category. Nothing else fills the list; fewer
   picks (or none) is fine. Apps without a fixed monthly price are shown
   (the page says how they are sold); discontinued apps, the app itself,
   duplicates and products already among the free picks are skipped. */
export function paidAlternatives(app, apps) {
  const bySlug = new Map(apps.map((a) => [a.slug, a]));
  // An empty competitorSlugs says "no direct rival in the directory": no paid
  // picks, and no fallback to the related apps.
  const rivals = Array.isArray(app.competitorSlugs);
  const slugs = rivals ? app.competitorSlugs : app.relatedSlugs ?? [];
  const out = [];
  const seen = new Set([app.slug]);
  for (const slug of slugs) {
    const a = bySlug.get(slug);
    if (out.length >= PAID_PICKS_MAX || !listed(a) || seen.has(a.slug)) continue;
    if (!rivals && a.category !== app.category) continue;
    if ((app.alternatives ?? []).some((f) => sameProduct(a, f, apps))) continue;
    seen.add(a.slug);
    out.push(a);
  }
  return out;
}

/* Price cell of a paid pick: the price as the app page prints it. */
export function paidPrice(a) {
  return priceText(a);
}

/* ItemList entry for a paid pick: a plain list item pointing at our page
   for it, like the free picks. The price stays on the page only. */
export function paidListItem(a, position) {
  return { '@type': 'ListItem', position, name: a.name, url: `https://canivibecodeit.com/${a.slug}` };
}

/* ---------- head: title, H1, description ---------- */

// When on, the year goes in the title only while the newest check in the
// app's data is from the current year. Off for now: every check date is from
// one year, so the year would leave every title at once on 1 January.
export const TITLE_YEAR = false;

/* A fixed group of 75 alternatives pages keeps the head it had before the
   paid picks were added, so the two can be compared (lib/legacy-heads.js).
   New pages never join it; an app that gets a searchName leaves it. */
export function keepsLegacyHead(app) {
  return app.searchName === undefined && LEGACY_HEAD_SLUGS.has(app.slug);
}

/* The head as it was: free picks only. */
export function legacyAltHead(name, seoName, free) {
  return {
    title: `${free} ${seoName} alternatives: free, open source, or one prompt away`,
    h1: `${name} alternatives: ${free} free & open-source picks`,
    description: `Every real ${name} alternative: free tiers, open source picks, self-hosted options, and whether an AI agent can just build you one. GitHub stars and last activity checked, no pay-to-list.`,
  };
}

/* "Open-source" goes in the head only when one of the free picks is. The pages
   in OPEN_SOURCE_HEAD_SLUGS were live with the word before this rule and keep
   it for now. */
export function headSaysOpenSource(app) {
  return OPEN_SOURCE_HEAD_SLUGS.has(app.slug) || (app.alternatives ?? []).some(isOpenSource);
}

// "Figma itself", or the product the price belongs to when it is another one
// than the page is about ("Xnapper" on the page of Shots.so).
const itself = (app, name) => {
  const subject = priceSubject(app, name);
  return subject === name ? `${name} itself` : subject;
};

// "1 paid tool", "8 paid tools".
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* The head for a page that shows `free` free picks and `paid` paid ones.
   `name` is the page name (searchName, or the first of a pair), used
   throughout, the price clause included. `checked` = newest check date in
   the app's data (YYYY-MM-DD) or null. */
export function altHead(app, { name, seoName, free, paid, checked, now = new Date(), withYear = TITLE_YEAR }) {
  const year = now.getUTCFullYear();
  const showYear = withYear && typeof checked === 'string' && checked.startsWith(`${year}-`);
  const total = free + paid;
  // A free app with an optional paid extra (paidExtra): the price is the extra's.
  const price =
    app.priceMonthly == null
      ? ''
      : app.paidExtra
        ? ` ${name} itself is free; ${app.paidExtra} costs ${priceLabel(app, { grouped: true })}.`
        : needsPriceClause(app)
          ? ` ${itself(app, name)}${priceClause(app)}.`
          : ` ${itself(app, name)} ${hasLivePrice(app) ? `costs ${monthlyText(app)}` : priceLabel(app, { grouped: true })}${priceRemark(app)}.`;
  // A price with more to it than "$15/mo" (its unit, a condition) takes the room
  // of the words before it when the text gets too long.
  const wordings = (texts) => (price !== '' && (needsPriceClause(app) || !/\/mo\b/.test(price)) ? fitting(texts) : texts[0]);
  const withPaid = (picks) =>
    wordings([' from the directory, each with its pricing and our verdict', ', each with its pricing and our verdict', ', with prices and verdicts'].map(
      (what) => `${total} ${name} alternatives: ${picks} and ${count(paid, 'paid tool', 'paid tools')}${what}.${price}`,
    ));
  if (!headSaysOpenSource(app)) {
    const picks = count(free, 'free pick', 'free picks');
    return {
      title: `${total} ${seoName} alternatives${showYear ? ` (${year})` : ''}: ${paid > 0 ? 'free and paid' : 'all free'}`,
      h1: `${name} alternatives: ${paid > 0 ? `${free} free, ${paid} paid` : picks}`,
      description:
        paid > 0
          ? withPaid(picks)
          : `${total} ${name} alternatives: ${picks}, each checked by hand.${price}`,
    };
  }
  const kinds = paid > 0 ? 'free, open-source and paid' : 'free and open-source';
  const freePicks = count(free, 'free and open-source pick', 'free and open-source picks');
  return {
    title: `${total} ${seoName} alternatives${showYear ? ` (${year})` : ''}: ${kinds}`,
    h1: paid > 0 ? `${name} alternatives: ${free} free & open-source, ${paid} paid` : `${name} alternatives: ${count(free, 'free & open-source pick', 'free & open-source picks')}`,
    description:
      paid > 0
        ? withPaid(freePicks)
        : wordings(['with licence, stars and last activity checked', 'licence and last activity checked'].map((what) => `${total} ${name} alternatives: ${freePicks}, ${what}.${price}`)),
  };
}

/* ---------- the page's own answers ---------- */

const ANSWER_PICKS = 3;
// The first picks as the page orders them, each product named once.
const namedPicks = (picks) => picks.filter((p, i) => picks.findIndex((x) => x.name === p.name) === i).slice(0, ANSWER_PICKS);

// The app's own free edition among its picks: "self-hosted Grist".
const pickName = (pick, name) => (pick.name.toLowerCase() === name.toLowerCase() ? `self-hosted ${pick.name}` : pick.name);

/* First sentence of the page, true and complete by itself: the first free
   picks as the page orders them, what the app costs, how many paid tools
   follow. `picks` are the free picks shown, `paid` the number of paid ones. */
export function altIntro(app, { name, picks, paid }) {
  const clause = priceClause(app);
  const more = paid > 0 ? `this page also lists ${count(paid, 'paid alternative', 'paid alternatives')}` : '';
  const rest = [clause && `${itself(app, name)}${clause}`, more].filter(Boolean).join(', and ');
  return `Free alternatives to ${name} include ${listNames(namedPicks(picks).map((p) => pickName(p, name)))}${rest && `; ${rest}`}.`;
}

const PLATFORM_NAMES = {
  macos: 'macOS', windows: 'Windows', linux: 'Linux', ios: 'iOS', android: 'Android',
  'browser-extension': 'browser extension', cli: 'command line',
};

// "Penpot (MPL-2.0; web, self-hosted)"
function pickWithFacts(pick, name) {
  const label = pickName(pick, name);
  const license = pickLicense(pick);
  const terms =
    license === 'proprietary-free' ? 'free, closed source'
      : license && !license.includes('(') ? formatLicense(license)
        : isOpenSource(pick) ? 'open source' : 'free';
  const platforms = (pick.platforms ?? []).map((p) => PLATFORM_NAMES[p] ?? p).join(', ');
  return `${label} (${[terms, platforms].filter(Boolean).join('; ')})`;
}

/* "What is a free alternative to X?" */
export function freeAlternativeAnswer({ name, picks, checked }) {
  const rest = new Set(picks.map((p) => p.name)).size - ANSWER_PICKS;
  return `Free alternatives to ${name} include ${listNames(namedPicks(picks).map((p) => pickWithFacts(p, name)))}.${
    rest > 0 ? ` This page lists ${rest} more.` : ''
  }${checked ? ` Last checked ${checked}.` : ''}`;
}
