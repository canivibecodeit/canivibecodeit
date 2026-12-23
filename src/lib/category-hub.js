/* Category pages that lead with free picks ("hubs"). The groups come from
   category-hub-groups.js; every sentence is a field of an entry or a fixed
   pattern filled from fields. A hub is shown only while it passes hubProblems()
   below; otherwise the category keeps its plain list of paid apps.
   Time alone never changes a hub's title, H1 or picks: picks keep showing the
   day they were checked, however long ago. What does go with age is the left-out
   section, the free plans section and the prices, which are wrong sooner. staleParts() lists what
   is due for a new check (scripts/category-hubs.mjs prints it). */
import {
  allApps,
  ALTERNATIVES_PAGE_MIN,
  CATEGORIES,
  formatUsd,
  formatLicense,
  isOnSale,
  productPageLink,
  productSlug,
  productsWithPage,
  runsText,
} from './apps.js';
import { HUB_GROUPS } from './category-hub-groups.js';
import { FREE_TABLES, freeTable, staleFreeLimits } from './free-limits.js';
import { newestDay } from './freshness.js';
import { listPrice } from './plan-facts.js';

export const GATE = {
  minPaidApps: 8,
  minPicks: 5,
  minFacts: 5,
  factsMaxDays: 180, // licences and set-up facts: older ones are due for a check
  priceMaxDays: 120, // prices, free plans and left-out reasons: older ones are not shown
  minOwnWords: 150, // six-word runs no other hub has
  maxSimilarity: 0.6, // shared part of the runs of two hubs
  minLinkingPages: 3,
  titleMax: 70,
  maxGroups: 6,
};
// Plan tables read before this day are not used for "what the free plan gives".
export const FREE_PLANS_SINCE = '2026-12-01';
export const LEFT_OUT_MAX = 8;

const DAY = 86_400_000;
const daysOld = (day, now) => (newestDay([day], now) ? Math.floor((now - Date.parse(`${day}T00:00:00Z`)) / DAY) : Infinity);

/* Remarks about how or when a value was checked are not for readers; a text
   that carries one is left out. */
const NOT_FOR_READERS =
  /crawler (?:saw|could)|exposed (?:page|html|plan)|re-?check|could not be verified|unverified|not (?:published|verified)|caps verified|do not publish|static (?:page|html)|this pass|page showed|not safely|placeholder|\bTODO\b/i;
export const readerText = (s) => typeof s === 'string' && s.trim() !== '' && !NOT_FOR_READERS.test(s);

/* ---------- dates ---------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: MONTHS[m - 1], d };
};

/* "10 Aug 2026", "10 to 12 Aug 2026", "10 Aug to 22 Dec 2026": the oldest and
   the newest check behind a section. Null without a date. */
export function checkedRange(days) {
  const ds = days.filter(Boolean).sort();
  if (!ds.length) return null;
  const [a, b] = [parts(ds[0]), parts(ds.at(-1))];
  const end = `${b.d} ${b.m} ${b.y}`;
  if (ds[0] === ds.at(-1)) return end;
  if (a.y !== b.y) return `${a.d} ${a.m} ${a.y} to ${end}`;
  return a.m === b.m ? `${a.d} to ${end}` : `${a.d} ${a.m} to ${end}`;
}

/* ---------- picks ---------- */

const shortName = (app) => app.name.split(' / ')[0];
const altPageSlugs = (apps) => new Set(apps.filter((a) => (a.alternatives ?? []).length >= ALTERNATIVES_PAGE_MIN).map((a) => a.slug));

// A paid app named on the page links to its alternatives page when it has one.
const paidLink = (app, altPages) => ({
  name: shortName(app),
  href: altPages.has(app.slug) ? `/${app.slug}/alternatives` : `/${app.slug}`,
});

// The facts a pick is shown with. setupBlocker counts when it was looked at:
// null there means "installs clean".
const FACT_FIELDS = ['license', 'runs', 'install', 'gapVsPaid', 'dataFormat', 'engines'];
export function factCount(facts) {
  if (!facts) return 0;
  return FACT_FIELDS.filter((k) => facts[k] != null).length + (facts.setupBlocker !== undefined ? 1 : 0);
}

/* The pick as the page prints it, or null when the entry cannot carry it. */
function makePick([name, vs], cat, bySlug, altPages, now) {
  const app = bySlug.get(vs);
  const alt = (app?.alternatives ?? []).find((a) => a.name === name);
  const f = alt?.facts;
  if (!alt || !f || app.category !== cat || !isOnSale(app)) return null;
  if (alt.closesOn) return null; // a guide does not send anyone to a tool that ends
  if (!['license', 'runs', 'install', 'gapVsPaid'].every((k) => f[k] != null)) return null;
  if (factCount(f) < GATE.minFacts || !(f.sources ?? []).length) return null;
  if (daysOld(f.checkedOn, now) === Infinity) return null; // no real check date
  // "their cloud" is only printed when it is known what the hosted plan costs
  if (['cloud', 'both'].includes(f.runs) && !f.hosted) return null;
  if (![f.install, f.gapVsPaid].every(readerText)) return null;
  const page = productPageLink(alt.name, alt.url);
  return {
    name: alt.name,
    product: productSlug(alt.name, alt.url),
    url: alt.url,
    page: page ? `/alternative/${page.slug}` : null,
    // the repository, else the first source that is not the tool's own link
    source: alt.repo ?? f.sources.find((u) => u !== alt.url) ?? alt.url,
    isRepo: alt.repo != null,
    openSource: alt.type === 'open-source',
    ownFreePlan: f.ownFreePlan === true,
    license: formatLicense(f.license),
    runs: runsText(f),
    freePlan: f.freePlan ?? null,
    install: f.install,
    gap: f.gapVsPaid,
    vs: paidLink(app, altPages),
    checkedOn: f.checkedOn,
  };
}

/* ---------- the other sections ---------- */

/* Free tools an entry looked at and turned down, with its reason. Listed only
   while the reason itself was read recently (its own `checkedOn`), and never
   next to a pick of the same tool. */
function leftOutRow([name, vs], cat, bySlug, altPages, picked, now) {
  const app = bySlug.get(vs);
  const r = (app?.rejectedAlternatives ?? []).find((x) => x.name === name);
  if (!r || app.category !== cat || !isOnSale(app) || !readerText(r.desc)) return null;
  if (picked.has(productSlug(r.name, r.url)) || daysOld(r.checkedOn, now) === Infinity) return null;
  return { name: r.name, reason: r.desc, vs: paidLink(app, altPages), checkedOn: r.checkedOn };
}

const NO_FREE_PLAN = /^no\b|\bno (?:[a-z-]+ ){0,2}free (?:tier|plan)\b|^\$0(?!;)|\$0 base plan|\btakes \d/i;

/* What the vendor's free plan gives: only from a plan table read since
   FREE_PLANS_SINCE that has a $0 plan and says what it includes. */
export function freePlanText(app, now = Date.now()) {
  const p = app.pricing ?? {};
  if (!isOnSale(app) || !(p.tiersCheckedOn >= FREE_PLANS_SINCE) || daysOld(p.tiersCheckedOn, now) > GATE.priceMaxDays) return null;
  const caps = (p.freeTierCaps ?? '').trim();
  if (!readerText(caps) || NO_FREE_PLAN.test(caps)) return null;
  if (!(p.tiers ?? []).some((t) => t.monthly === 0)) return null;
  const text = caps.replace(/^\$0;\s*/, '').replace(/[.;\s]+$/, '');
  return text[0].toUpperCase() + text.slice(1);
}

/* A guide with the free plans table prints one price per product, the one of
   the first paid plan: in the table, in the YES section and in the list of
   paid apps. A price we converted to dollars is rounded and says "about". */
export const mainPrice = (paid) => (paid.monthly > 0 ? paid.monthly : paid.yearly);
export const usdText = (amount, converted) => (converted ? `about $${Math.round(amount)}` : `$${formatUsd(amount)}`);
const guidePrices = (table) =>
  new Map(
    [...table.rows, ...table.short, ...table.none, ...table.unread]
      .filter((r) => r.paid)
      .map((r) => [r.slug, { amount: mainPrice(r.paid), text: `${usdText(mainPrice(r.paid), r.paid.converted)}/mo`, checkedOn: r.checkedOn }]),
  );

// The day behind the price of a paid app: null when its text has no figure
// ("price on request"). A price that is not by the month comes from the table.
function priceDay(a) {
  if (a.priceMonthly != null) return a.pricing?.checkedOn;
  return /\d/.test(listPrice(a, { short: true })) ? (a.pricing?.tiersCheckedOn ?? a.pricing?.checkedOn) : null;
}

/* Paid apps with a YES verdict. The monthly prices are printed only when every
   one of them was checked recently, so the section carries one honest date; an
   older price of another kind is left out by itself. */
const isOld = (day, now) => day !== null && daysOld(day, now) > GATE.priceMaxDays;
function rebuildRows(apps, now, prices) {
  const yes = apps
    .filter((a) => a.verdict === 'yes')
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
    .map((a) => {
      const guide = prices.get(a.slug);
      const price = guide ?? { text: listPrice(a, { short: true }), checkedOn: priceDay(a) };
      return { slug: a.slug, name: shortName(a), price, byMonth: guide != null || a.priceMonthly != null };
    });
  const priced = yes.every(({ price, byMonth }) => !byMonth || !isOld(price.checkedOn ?? undefined, now));
  return yes.map(({ slug, name, price }) => {
    const shown = priced && !isOld(price.checkedOn, now);
    return {
      slug,
      name,
      price: shown ? price.text : null,
      checkedOn: shown ? price.checkedOn : null,
    };
  });
}

/* ---------- the hub ---------- */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function hubTitle(noun, picks) {
  return `Free and open-source ${noun}: ${plural(picks, 'pick', 'picks')}, checked`;
}

/* The hub for a category, or null when it has no groups. Built from data
   alone; whether it may be shown is hubProblems(). */
export function buildHub(cat, { apps = allApps(), now = Date.now(), groups = HUB_GROUPS } = {}) {
  const def = Object.hasOwn(groups, cat) ? groups[cat] : null;
  if (!def) return null;
  const inCat = apps.filter((a) => a.category === cat);
  // A guide compares with, counts and prices only what a new customer can buy.
  const paid = inCat.filter(isOnSale);
  const bySlug = new Map(apps.map((a) => [a.slug, a]));
  const altPages = altPageSlugs(apps);

  const missing = [];
  const seen = new Set();
  const sections = def.groups
    .map(([title, list]) => {
      const picks = [];
      for (const ref of list) {
        const pick = makePick(ref, cat, bySlug, altPages, now);
        if (!pick) missing.push(ref);
        else if (!seen.has(pick.product)) {
          seen.add(pick.product);
          picks.push(pick);
        }
      }
      return { title, picks, checked: checkedRange(picks.map((p) => p.checkedOn)) };
    })
    .filter((g) => g.picks.length);
  const picks = sections.flatMap((g) => g.picks);

  const allLeftOut = (def.leftOut ?? [])
    .map((ref) => {
      const row = leftOutRow(ref, cat, bySlug, altPages, seen, now);
      if (!row) missing.push(ref);
      return row;
    })
    .filter(Boolean)
    .slice(0, LEFT_OUT_MAX);
  const leftOut = allLeftOut.filter((r) => daysOld(r.checkedOn, now) <= GATE.priceMaxDays);
  // Where the free plans are stored as numbers they are compared in one table
  // (lib/free-limits.js); elsewhere each app's sentence is listed.
  const freePlanTable = freeTable(cat, paid, { maxDays: GATE.priceMaxDays, now, name: shortName });
  const freePlans = (Object.hasOwn(FREE_TABLES, cat) ? [] : paid)
    .map((a) => ({ slug: a.slug, name: shortName(a), text: freePlanText(a, now), checkedOn: a.pricing?.tiersCheckedOn }))
    .filter((r) => r.text)
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const prices = freePlanTable ? guidePrices(freePlanTable) : new Map();
  const rebuild = rebuildRows(paid, now, prices);
  const open = picks.filter((p) => p.openSource).length;
  const title = hubTitle(def.noun, picks.length);

  return {
    cat,
    title,
    description: `Free and open-source ${def.noun}, ${plural(picks.length, 'pick', 'picks')} by job: licence, how each one runs and what it lacks against a paid app. Plus ${plural(paid.length, 'paid app', 'paid apps')} with a verdict on each.`,
    counts: { picks: picks.length, open, plans: freePlanTable?.rows.length ?? 0, paid: paid.length, closed: inCat.length - paid.length, yes: rebuild.length },
    sections,
    picks,
    leftOut,
    leftOutChecked: checkedRange(leftOut.map((r) => r.checkedOn)),
    leftOutOld: allLeftOut.filter((r) => !leftOut.includes(r)).map((r) => r.name),
    freePlans,
    freePlansChecked: checkedRange(freePlans.map((r) => r.checkedOn)),
    freePlanTable,
    prices,
    rebuild,
    rebuildChecked: checkedRange(rebuild.map((r) => r.checkedOn)),
    // the newest check behind the picks: dateModified and the sitemap
    lastChecked: newestDay(picks.map((p) => p.checkedOn), now),
    missing,
  };
}

/* What is due for a new check on day `now`: picks past factsMaxDays, and the
   sections that are gone because their data is past priceMaxDays. */
export function staleParts(hub, apps = allApps(), now = Date.now()) {
  const paid = apps.filter((a) => a.category === hub.cat && isOnSale(a));
  const oldPlans = Object.hasOwn(FREE_TABLES, hub.cat) ? staleFreeLimits(paid, GATE.priceMaxDays, now) : paid.filter((a) => {
    const day = a.pricing?.tiersCheckedOn;
    return day >= FREE_PLANS_SINCE && !freePlanText(a, now) && freePlanText(a, Date.parse(`${day}T12:00:00Z`));
  });
  const oldPrices = paid.filter((a) => a.verdict === 'yes' && isOld(priceDay(a), now));
  return {
    picks: hub.picks.filter((p) => daysOld(p.checkedOn, now) > GATE.factsMaxDays).map((p) => p.name),
    leftOut: hub.leftOutOld,
    freePlans: oldPlans.map(shortName),
    prices: oldPrices.map(shortName),
  };
}

/* The summary under the H1, in parts so the page can link to its sections.
   Where every pick is software to install and the free plans are compared
   further down, the summary says so: that table starts far below on a phone. */
export function hubSummary({ cat, counts: c }) {
  if (Object.hasOwn(FREE_TABLES, cat) && c.open === c.picks) {
    return {
      picks: `${c.picks} free, open-source picks, each compared with a paid app.`,
      ...(c.plans && { ask: 'Rather not install anything?', plans: `See what the free plans of ${c.plans} paid products give you.` }),
      then: 'Below that,',
      paid: `all ${c.paid} paid apps`,
      rebuild: c.yes
        ? `; ${c.yes} of them ${c.yes === 1 ? 'gets' : 'get'} a YES: an AI agent can set up a personal replacement.`
        : '; none of them gets a YES on this site.',
    };
  }
  return {
    picks: `${plural(c.picks, 'free pick', 'free picks')}, ${c.open} of them marked open source, each compared with a paid app, and`,
    paid: `all ${c.paid} paid apps`,
    rebuild: c.yes
      ? `in the category. ${c.yes} of them ${c.yes === 1 ? 'is' : 'are'} a YES on this site: an AI agent can set up a personal replacement.`
      : 'in the category. None of them is a YES on this site.',
  };
}

/* ---------- the gate ---------- */

/* Every text a hub adds to the page, as one string. */
export function hubText(hub) {
  const s = hubSummary(hub);
  return [
    hub.title,
    s.picks,
    s.ask ?? '',
    s.plans ?? '',
    s.paid,
    s.rebuild,
    ...hub.sections.flatMap((g) => [g.title, ...g.picks.flatMap((p) => [p.name, p.license, p.runs, p.freePlan ?? '', p.install, p.vs.name, p.gap])]),
    ...hub.leftOut.flatMap((r) => [r.name, r.vs.name, r.reason]),
    ...hub.freePlans.flatMap((r) => [r.name, r.text]),
    ...(hub.freePlanTable
      ? [hub.freePlanTable.lead, ...hub.freePlanTable.rows.flatMap((r) => [r.name, ...r.answers.map((a) => a.text)]), ...hub.freePlanTable.short.flatMap((r) => [r.name, r.text])]
      : []),
    ...hub.rebuild.map((r) => r.name),
  ].join(' ');
}

const RUN = 6;
export function wordRuns(text) {
  const w = text.toLowerCase().match(/[a-z0-9$'.%]+/g) ?? [];
  const out = new Set();
  for (let i = 0; i + RUN <= w.length; i++) out.add(w.slice(i, i + RUN).join(' '));
  return out;
}

/* What keeps a hub off the page, as short texts; empty = it may be shown.
   `others` = the other hubs, for the "is it different" rule. */
export function hubProblems(hub, others = []) {
  const bad = [];
  const { counts: c } = hub;
  if (c.paid < GATE.minPaidApps) bad.push(`${c.paid} paid apps, needs ${GATE.minPaidApps}`);
  if (c.picks < GATE.minPicks) bad.push(`${c.picks} picks with full facts, needs ${GATE.minPicks}`);
  // every app page links to its category page
  if (c.paid + c.closed < GATE.minLinkingPages) bad.push('linked from too few pages');
  if (hub.title.length > GATE.titleMax) bad.push(`title is ${hub.title.length} characters`);
  if (hub.sections.length > GATE.maxGroups) bad.push(`${hub.sections.length} groups`);
  const { own, similarity } = hubDifference(hub, others);
  if (own < GATE.minOwnWords) bad.push(`${own} words of its own, needs ${GATE.minOwnWords}`);
  if (similarity >= GATE.maxSimilarity) bad.push(`${Math.round(similarity * 100)}% the same as another hub`);
  return bad;
}

export function hubDifference(hub, others = []) {
  const mine = wordRuns(hubText(hub));
  const rest = others.filter((o) => o.cat !== hub.cat).map((o) => wordRuns(hubText(o)));
  const own = [...mine].filter((r) => !rest.some((o) => o.has(r))).length;
  let similarity = 0;
  for (const o of rest) {
    const shared = [...mine].filter((r) => o.has(r)).length;
    similarity = Math.max(similarity, shared / (mine.size + o.size - shared || 1));
  }
  return { own, similarity };
}

export function allHubs(options) {
  return Object.keys(HUB_GROUPS).filter((c) => c in CATEGORIES).map((c) => buildHub(c, options));
}

// The checks depend on the day, so the result is kept for that day only.
let cache = { day: null, hubs: new Map() };
export function categoryHub(cat) {
  const day = new Date().toISOString().slice(0, 10);
  if (cache.day !== day) {
    const hubs = allHubs();
    cache = { day, hubs: new Map(hubs.filter((h) => hubProblems(h, hubs).length === 0).map((h) => [h.cat, h])) };
  }
  return cache.hubs.get(cat) ?? null;
}

/* ---------- small categories ---------- */

/* Categories with only a few apps: the page stays, for readers, but is not
   offered to search engines until it passes as a hub. */
export const SMALL_CATEGORIES = new Set([
  'bookmarks', 'ai-audio', 'ai-search', 'commerce', 'testimonials', 'voice-dictation', 'whiteboard', 'tasks-calendar',
]);
export const isUnlistedCategory = (cat) => SMALL_CATEGORIES.has(cat) && !categoryHub(cat);

/* ---------- free tools no other page links to ---------- */

/* A free tool's own page is linked from the alternatives pages of the apps it
   replaces. When none of those apps has one, the category page links it. */
export function looseProducts(cat) {
  const altPages = altPageSlugs(allApps());
  const picked = new Set(categoryHub(cat)?.picks.map((p) => p.product));
  return productsWithPage()
    .filter((p) => p.category === cat && !picked.has(p.slug) && !p.pairings.some(({ app }) => altPages.has(app.slug)))
    .map((p) => ({ slug: p.slug, name: p.name, apps: p.pairings.length }));
}
