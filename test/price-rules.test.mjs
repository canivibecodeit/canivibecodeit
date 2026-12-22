/* What a price sentence may say (lib/plan-facts.js), one test per rule, with
   apps that once broke it as cases and a scan of every app. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { altIntro, altSearchName } from '../src/lib/alt-page.js';
import { allApps, getApp, isOnSale } from '../src/lib/apps.js';
import { cheapestPlan, costAnswer, freeAnswer, noFixedPriceClause, priceClause, soldOnce } from '../src/lib/plan-facts.js';

const cost = (slug) => costAnswer(getApp(slug));
const clause = (slug) => priceClause(getApp(slug));
const live = allApps().filter((a) => !a.discontinued && !a.productChangedOn);
const texts = (app) => [costAnswer(app), freeAnswer(app) ?? '', priceClause(app)];

test('a converted price says "about" and names the currency the vendor bills in', () => {
  assert.match(cost('n8n-cloud'), /^n8n Cloud costs about \$27\.73 a month.*billed in euros/);
  for (const slug of ['mullvad', 'postfast', 'zenkit', 'zeeg', 'fibery']) {
    assert.match(cost(slug), /about \$.*billed in euros/, slug);
    assert.match(clause(slug), /about \$/, slug);
  }
  assert.match(cost('freeagent'), /billed in British pounds/);
  for (const app of live.filter((a) => a.pricing?.convertedFrom)) {
    for (const t of texts(app)) assert.doesNotMatch(t, /(?<!about )\$[1-9]/, `${app.slug}: ${t}`);
  }
});

test('a middle plan is named as such, and never contradicts the start price', () => {
  assert.match(cost('trello'), /^Trello has paid plans from \$6 per user a month.*\(Standard\); Premium costs \$12\.50 per user a month/);
  for (const [slug, from] of Object.entries({ trello: '$6', 'icloud-plus': '$0.99', 'google-one': '$1.99', 'microsoft-365-personal': '$1.99', figma: '$5', basecamp: '$29', shopify: '$5', chatgpt: '$8', cursor: '$8', elevenlabs: '$6', zendesk: '$25', opusclip: '$15' })) {
    assert.ok(clause(slug).startsWith(` has paid plans from ${from} `), `${slug}:${clause(slug)}`);
    assert.ok(cost(slug).includes(` has paid plans from ${from} `), `${slug}: ${cost(slug)}`);
  }
  for (const app of live.filter(isOnSale)) {
    const low = cheapestPlan(app);
    if (soldOnce(app) || !(low?.monthly > 0) || /bills by usage/.test(costAnswer(app))) continue;
    const first = Number(costAnswer(app).match(/\$([\d,.]*\d)/)[1].replace(/,/g, ''));
    assert.ok(first <= low.monthly + 0.011, `${app.slug}: ${costAnswer(app)}`);
  }
});

test('the unit a vendor prices by is always printed', () => {
  const units = {
    buffer: 'channel', datadog: 'host', posteahora: 'connected account', zernio: 'connected account', showtrust: 'project', eloqra: 'project',
    erpnext: 'site', salestouch: 'LinkedIn account', woodpecker: 'LinkedIn account', bamboohr: 'employee', airtable: 'collaborator',
    supernormal: 'user', lemlist: 'user', promptdc: 'user', hedy: 'user', meshy: 'user', littlebird: 'user', wholana: 'user', setmore: 'user',
  };
  for (const [slug, unit] of Object.entries(units)) {
    assert.match(cost(slug), new RegExp(`\\$[\\d.]+ per ${unit} a month`), slug);
    assert.match(clause(slug), new RegExp(`\\$[\\d.]+ per ${unit} a month`), slug);
  }
  // a subscription for one person has no seats
  for (const slug of ['spotify-premium', 'apple-music', 'strava', 'headspace', 'tidal']) assert.doesNotMatch(cost(slug), /per user a month (?:\(|billed)/, slug);
});

test('a plan table that covers one part of a suite names that part', () => {
  const a = freeAnswer(getApp('superhuman'));
  assert.match(a, /^No, Superhuman Mail has no free plan\. The free Superhuman plan covers Go, Docs and Grammarly, without Mail\. /);
  assert.match(freeAnswer(getApp('speechify')), /up to 5 uploaded files; voice typing/);
  assert.match(getApp('woodpecker').pricing.tiers.find((t) => t.name === 'LinkedIn').limits, /unlimited team members/);
  assert.match(cost('uptime'), /^Better Stack (?:costs|has) /);
});

test('bought once: the price is given as such, never as a monthly figure or as usage', () => {
  assert.match(cost('goodlinks'), /^GoodLinks costs \$9\.99 once /);
  assert.match(cost('scrivener'), /^Scrivener is bought once, from \$23\.99 .* to \$59\.99 /);
  assert.match(cost('things-3'), /^Things 3 is bought once, /);
  for (const slug of ['dxo-photolab', 'luminar-neo', 'on1-photo-raw', 'screenflow', 'simplemind', 'macwhisper', 'closerscopy']) {
    assert.match(cost(slug), /\$[\d.]+/, slug);
    assert.match(cost(slug), /\bonce\b/, slug);
    assert.doesNotMatch(noFixedPriceClause(getApp(slug)), /usage/, slug);
  }
  for (const app of live.filter((a) => a.pricing?.unit === 'one-time')) assert.doesNotMatch(costAnswer(app).split('. ')[0], / a month/, app.slug);
});

test('terms, add-ons, credit packs and bigger packages are no plans', () => {
  assert.doesNotMatch(cost('novoresume'), /3 Months|\$18/);
  for (const slug of ['kickresume', 'babbel']) assert.doesNotMatch(cost(slug), /quarter|3 months|6 months/i, slug);
  assert.doesNotMatch(cost('fireflies-ai'), /credit/i);
  assert.doesNotMatch(cost('gleek'), /activity/i);
  // the package comes on top of a pay-as-you-go base
  assert.match(cost('posthog'), /^PostHog bills by usage /);
  assert.doesNotMatch(cost('new-relic'), /\$10 /);
  // the yearly rate of one plan is not compared with the monthly rate of another
  assert.match(cost('opusclip'), /^OpusClip has paid plans from \$15 a month \(Starter/);
  assert.match(cost('fly-io'), /^Fly\.io bills by usage /);
  // the same when only the row's text says so
  const row = (name, monthly, limits) => ({ name, monthly, annualPerMonth: null, per: 'workspace', limits });
  const metered = { name: 'Thing', priceMonthly: null, pricing: { unit: 'usage', basis: 'usage-based', tiersCheckedOn: '2026-12-21', tiers: [row('Free', 0, '3 machines'), row('Developer', null, 'No platform fee; per-second billing.'), row('Team', 250, '2,500 machines')] } };
  assert.equal(costAnswer(metered), 'Thing bills by usage (checked 2026-12-21). Plans with a fixed price start at $250 a month (Team).');
  for (const app of live) {
    const kinds = (app.pricing?.tiers ?? []).filter((t) => t.kind && t.kind !== 'usage' && t.name !== app.pricing.plan);
    for (const t of kinds) assert.ok(!costAnswer(app).includes(`(${t.name}`) && !costAnswer(app).includes(` is ${t.name} at `), `${app.slug}: ${t.name}`);
  }
});

test('the top price follows the headline and is never below it', () => {
  for (const app of live) {
    const top = costAnswer(app).match(/The top listed price is .+? at (?:about )?\$([\d,.]*\d)/);
    if (!top) continue;
    assert.ok(Number(top[1].replace(/,/g, '')) > (app.priceMonthly ?? 0), `${app.slug}: ${costAnswer(app)}`);
  }
  // headline on yearly billing, a range that started from other plans before
  assert.match(cost('elicit'), /^Elicit costs \$11 per user a month billed yearly \(Plus, .*\. The top listed price is /);
  assert.doesNotMatch(cost('elicit'), /run from/);
});

test('a limit the vendor does not state is left out of the free plan', () => {
  for (const slug of ['ahrefs', 'devin', 'cursor', 'windsurf', 'spotify-premium']) {
    assert.doesNotMatch(freeAnswer(getApp(slug)), /published|publicly|stated|numeric/, slug);
  }
  assert.doesNotMatch(cost('linktree'), /Paid is the paid plan/);
});

test('no page falls back to "usage-based" for a price it does not know', () => {
  assert.doesNotMatch(readFileSync('src/pages/alternative/[slug].astro', 'utf8'), /'usage-based'/);
  assert.equal(noFixedPriceClause(getApp('sage-accounting')), 'has no US dollar price');
  for (const app of live.filter((a) => a.priceMonthly == null)) {
    const says = /usage/.test(noFixedPriceClause(app));
    const billed = app.pricing?.unit === 'usage' || app.pricing?.tiers?.some((t) => t.kind === 'usage' || /pay[- ]?as/i.test(t.name));
    assert.ok(!says || billed, `${app.slug}: ${noFixedPriceClause(app)}`);
  }
});

test('the shared list of apps is never sorted in place by a page', () => {
  assert.match(readFileSync('src/pages/index.astro', 'utf8'), /\[\.\.\.allApps\(\)\]\.sort\(/);
  assert.doesNotMatch(readFileSync('src/pages/index.astro', 'utf8'), /(?<!\.\.\.)allApps\(\)\.sort\(/);
});

test('the open edition of the app itself is told apart from the app', () => {
  for (const slug of ['grist', 'newsblur-premium']) {
    const app = getApp(slug);
    const intro = altIntro(app, { name: altSearchName(app), picks: app.alternatives, paid: 0 });
    assert.ok(intro.includes(`self-hosted ${altSearchName(app)}`), `${slug}: ${intro}`);
  }
});
