/* What a price sentence may say (lib/plan-facts.js), one test per rule, with
   apps that once broke it as cases and a scan of every app. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { altHead, altIntro, altSearchName } from '../src/lib/alt-page.js';
import { allApps, getApp, hasLivePrice, isGone, isOnSale, isRepurposed } from '../src/lib/apps.js';
import { cheapestPlan, costAnswer, freeAnswer, isConverted, listPrice, listSpend, monthlyText, needsPriceClause, noFixedPriceClause, priceClause, priceText, reportedBy, soldOnce, wholeUsd, yearlyText } from '../src/lib/plan-facts.js';
import { saidMinimum, validateApp } from '../src/lib/validate-app.js';

const cost = (slug) => costAnswer(getApp(slug));
const clause = (slug) => priceClause(getApp(slug));
const live = allApps().filter((a) => !a.discontinued && !a.productChangedOn);
const texts = (app) => [costAnswer(app), freeAnswer(app) ?? '', priceClause(app)];

test('a converted price says "about" and names the currency the vendor bills in', () => {
  assert.match(cost('n8n-cloud'), /^n8n Cloud costs about \$26 a month.*billed in euros/);
  for (const slug of ['mullvad', 'postfast', 'superscribe', 'limesurvey-cloud']) {
    assert.match(cost(slug), /about \$.*billed in euros/, slug);
    assert.match(clause(slug), /about \$/, slug);
  }
  assert.match(cost('freeagent'), /billed in British pounds/);
  // a vendor with dollar prices of its own is not converted
  for (const slug of ['zenkit', 'zeeg', 'fibery', 'heyflow', 'proton-drive-plus']) assert.doesNotMatch(cost(slug), /about|euros/, slug);
  for (const app of live.filter((a) => a.pricing?.convertedFrom)) {
    for (const t of [...texts(app), priceText(app)]) assert.doesNotMatch(t, /(?<!about )\$[1-9]/, `${app.slug}: ${t}`);
  }
});

test('a middle plan is named as such, and never contradicts the start price', () => {
  assert.match(cost('trello'), /^Trello has paid plans from \$6 per user a month.*\(Standard\); Premium costs \$12\.50 per user a month/);
  for (const [slug, from] of Object.entries({ trello: '$6', 'icloud-plus': '$0.99', 'google-one': '$1.99', 'microsoft-365-personal': '$1.99', basecamp: '$29', shopify: '$5', chatgpt: '$8', cursor: '$8', elevenlabs: '$6', zendesk: '$25' })) {
    assert.ok(clause(slug).startsWith(` has paid plans from ${from} `), `${slug}:${clause(slug)}`);
    assert.ok(cost(slug).includes(` has paid plans from ${from} `), `${slug}: ${cost(slug)}`);
  }
  for (const app of live.filter(isOnSale)) {
    const low = cheapestPlan(app);
    if (soldOnce(app) || !(low?.monthly > 0) || /bills by usage/.test(costAnswer(app))) continue;
    const first = Number(costAnswer(app).match(/\$([\d,.]*\d)/)[1].replace(/,/g, ''));
    assert.ok(first <= (isConverted(app) ? wholeUsd(low.monthly) : low.monthly) + 0.011, `${app.slug}: ${costAnswer(app)}`);
  }
});

test('the unit a vendor prices by is always printed', () => {
  const units = {
    buffer: 'channel', datadog: 'host', zernio: 'connected account', showtrust: 'project',
    erpnext: 'site', salestouch: 'LinkedIn account', homebase: 'location', bamboohr: 'employee', airtable: 'collaborator',
    'otter-ai': 'user', meshy: 'user', littlebird: 'user', setmore: 'user',
  };
  for (const [slug, unit] of Object.entries(units)) {
    assert.match(cost(slug), new RegExp(`\\$[\\d.]+ per ${unit} a month`), slug);
    assert.match(clause(slug), new RegExp(`\\$[\\d.]+ per ${unit} a month`), slug);
  }
  // a subscription for one person has no seats
  for (const slug of ['spotify-premium', 'apple-music', 'strava', 'headspace', 'tidal', 'hedy', 'promptdc']) assert.doesNotMatch(cost(slug), /per user a month (?:\(|billed)/, slug);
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
  for (const slug of ['dxo-photolab', 'luminar-neo', 'on1-photo-raw', 'screenflow', 'simplemind', 'macwhisper']) {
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
  assert.match(cost('opusclip'), /^OpusClip costs \$15 a month \(Starter/);
  // plans for students, a developer product, credit packs and two years paid up front
  assert.match(cost('otter-ai'), /^Otter\.ai costs \$16\.99 per user a month.* \(Pro, /);
  assert.match(cost('roboform'), /^RoboForm costs \$2\.49 a month, billed yearly/);
  assert.match(cost('docusign'), /top listed price is IAM Professional /);
  assert.match(cost('instantly'), /^Instantly costs \$47 a month/);
  assert.match(cost('deleteme'), /^DeleteMe costs \$10\.75 a month, billed yearly at \$129 /);
  assert.match(cost('fly-io'), /^Fly\.io bills by usage /);
  // the same when only the row's text says so
  const row = (name, monthly, limits) => ({ name, monthly, annualPerMonth: null, per: 'workspace', limits });
  const metered = { name: 'Thing', priceMonthly: null, pricing: { unit: 'usage', basis: 'usage-based', tiersCheckedOn: '2026-12-21', tiers: [row('Free', 0, '3 machines'), row('Developer', null, 'No platform fee; per-second billing.'), row('Team', 250, '2,500 machines')] } };
  assert.equal(costAnswer(metered), 'Thing bills by usage (checked 2026-12-21). Plans with a fixed price start at $250 a month (Team).');
  for (const app of live) {
    const kinds = (app.pricing?.tiers ?? []).filter((t) => t.kind && !['usage', 'plan'].includes(t.kind) && t.name !== app.pricing.plan);
    for (const t of kinds) assert.ok(!costAnswer(app).includes(`(${t.name}`) && !costAnswer(app).includes(` is ${t.name} at `), `${app.slug}: ${t.name}`);
  }
});

test('the top price follows the headline and is never below it', () => {
  for (const app of live) {
    const top = costAnswer(app).match(/The top listed price is .+? at (?:about )?\$([\d,.]*\d)/);
    if (!top) continue;
    assert.ok(Number(top[1].replace(/,/g, '')) > (app.priceMonthly ?? 0), `${app.slug}: ${costAnswer(app)}`);
  }
  assert.match(cost('elicit'), /^Elicit costs \$19 per user a month \(Plus, Academic, checked [\d-]+\), or \$11 a month billed yearly \(checked [\d-]+\)\. The top listed price is /);
  assert.doesNotMatch(cost('elicit'), /run from/);
});

test('a limit the vendor does not state is left out of the free plan', () => {
  for (const slug of ['ahrefs', 'cursor', 'spotify-premium']) {
    const app = structuredClone(getApp(slug));
    app.pricing.tiersCheckedOn = '2026-12-22'; // whatever day the table was read
    assert.doesNotMatch(freeAnswer(app), /published|publicly|stated|numeric/, slug);
  }
  assert.doesNotMatch(cost('linktree'), /Paid is the paid plan/);
});

test('no page falls back to "usage-based" for a price it does not know', () => {
  assert.doesNotMatch(readFileSync('src/pages/alternative/[slug].astro', 'utf8'), /'usage-based'/);
  assert.equal(noFixedPriceClause({ pricing: { currency: 'GBP' } }), 'has no US dollar price');
  assert.equal(noFixedPriceClause(getApp('make')), 'has no confirmed price on this page');
  assert.equal(noFixedPriceClause(getApp('personio')), 'has no fixed price on this page');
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

/* ---- a "from" price names who can buy it ---- */
const plan = (name, monthly, more = {}) => ({ name, monthly, annualPerMonth: null, per: 'user', limits: null, notes: null, ...more });
const sold = (tiers, more = {}) => ({ slug: 'thing', name: 'Thing', category: 'dev', priceMonthly: null, pricing: { plan: null, unit: 'per-seat', basis: 'monthly per user', tiersCheckedOn: '2026-12-22', tiers }, ...more });

test('a plan with a minimum number of seats sets "from" only when every plan has one, and says so', () => {
  const solo = plan('Solo', 20);
  const team = plan('Team', 15, { minSeats: 3 });
  assert.equal(priceClause(sold([team, solo])), ' has paid plans from $20 per user a month');
  const teams = sold([team, plan('Business', 30, { minSeats: 10 })]);
  assert.equal(priceClause(teams), ' has paid plans from $15 per user a month (at least 3 seats)');
  assert.equal(costAnswer(teams), 'Thing has paid plans from $15 per user a month (Team, at least 3 seats, checked 2026-12-22). The top listed price is Business at $30 per user a month (at least 10 seats).');
  assert.match(cost('monday-com'), /\(Basic, at least 3 seats, /);
  for (const [slug, price] of Object.entries({ surveymonkey: '$149', scribe: '$35', 'fathom-ai': '$20', 'adobe-express': '$9.99', figma: '$20', apify: '$19', aura: '$15', iconik: '$65' })) {
    assert.ok(clause(slug).startsWith(` costs ${price} `), `${slug}:${clause(slug)}`);
  }
  for (const app of live) {
    const low = cheapestPlan(app);
    const said = [priceClause(app), costAnswer(app)].filter((t) => / from \$/.test(t));
    if (low?.minSeats > 1) for (const t of said) assert.match(t, /at least [\d,]+ /, `${app.slug}: ${t}`);
  }
});

test('an offer is printed as one, and a yearly price that is only an offer is left out', () => {
  assert.equal(priceClause(sold([plan('Pro', 5, { promo: 'first-year price' })])), ' has paid plans from $5 per user a month (first-year price)');
  const yearly = costAnswer(sold([plan('Pro', 12, { annualPerMonth: 4, yearlyPromo: true })]));
  assert.ok(yearly.includes('$12') && !yearly.includes('$4'), yearly);
  assert.match(cost('revid'), /promotional price/);
  assert.doesNotMatch(cost('aioseo'), /first-year price/); // the table has the regular price now
  assert.match(cost('tensor-art'), / \$9\.90 a month \((?!.*promotional)/);
  assert.match(cost('pixpa'), /\$7\.20 a month billed yearly/); // the price after the first year
});

test('the validator asks for minSeats when the text of a row gives a minimum', () => {
  const app = structuredClone(getApp('monday-com'));
  const seats = (a) => validateApp(a, 'monday-com.json').filter((x) => /minSeats/.test(x));
  assert.deepEqual(seats(app), []);
  const t = app.pricing.tiers.find((x) => x.name === 'Basic');
  delete t.minSeats;
  assert.equal(seats(app).length, 1);
  t.minSeats = null;
  assert.deepEqual(seats(app), []);
  t.minSeats = 1;
  assert.equal(seats(app).length, 1);
  const min = (limits) => saidMinimum({ limits });
  for (const [text, n] of [['From 3 users; API', 3], ['2 to 200 seats: everything', 2], ['Minimum 25 billable users', 25], ['1 to 5 users', null], ['Price for up to 100 users', null], ['API; free for 2 years', null]]) assert.equal(min(text), n, text);
});

test('the price belongs to the product that is named', () => {
  const alt = (slug) => {
    const app = getApp(slug);
    const name = altSearchName(app);
    return `${altIntro(app, { name, picks: app.alternatives, paid: 2 })} ${altHead(app, { name, seoName: name, free: 3, paid: 2, checked: null }).description}`;
  };
  assert.match(alt('shots'), /; Xnapper costs \$5 .* Xnapper costs \$5/);
  assert.match(alt('home-assistant-cloud'), /Home Assistant Cloud itself costs \$6\.50 /); // renamed, one product
  assert.doesNotMatch(alt('shots'), /Shots\.so (?:itself )?costs/);
  assert.match(alt('superhuman'), /; Superhuman Mail has paid plans from \$30/);
  // a middle plan is no "costs $12.50/mo" in a description either
  assert.match(alt('trello'), /Trello itself has paid plans from \$6 per user a month\.$/);
  assert.equal(needsPriceClause(getApp('trello')), true);
  assert.equal(needsPriceClause(getApp('github-copilot')), false);
});

test('passes, sale fees and closed products have their own words', () => {
  assert.match(cost('openpte'), /^OpenPTE is sold as passes, from \$3\.99 \(3-day pass\) to \$34\.99 \(60-day pass\) /);
  assert.match(cost('100-questions'), /^100 Questions is bought once, from \$9 \(First benchmark\) to \$99 /);
  assert.match(cost('paddle'), /^Paddle charges a fee on each sale /);
  assert.equal(cost('smartlook'), 'Smartlook has no paid plans for new customers.');
  assert.equal(clause('smartlook'), ' is closed to new customers');
  assert.match(clause('twist'), / until it closes in March 2027$/);
  for (const [slug, price] of Object.entries({ clerky: '$819', 'stripe-atlas': '$500', firstbase: '$399', thrivecart: '$495' })) assert.ok(cost(slug).includes(` costs ${price} once `), cost(slug));
  assert.match(cost('buttondown'), /^Buttondown costs \$9 a month, or \$7\.50 a month billed yearly \(Up to 1,000 subscribers, /);
});

test('a price nobody can pay for one month alone is not the start price', () => {
  // several seats, or several months paid at once
  for (const [slug, start] of Object.entries({ smallpdf: ' costs $12 a month', paste: ' costs $3.99 per user a month', rezi: ' costs $29 a month', 'tensor-art': ' costs $9.90 a month', macrofactor: ' costs $11.99 a month' })) {
    assert.equal(clause(slug), start);
    assert.ok([' (', ', or $'].some((next) => cost(slug).includes(`${start}${next}`)), cost(slug));
  }
  assert.doesNotMatch(cost('legalzoom'), /43\.17/);
});

test('a pass and a license next to a cheaper one: the price line says what it buys', () => {
  assert.equal(priceText(getApp('openpte')), 'from $3.99 for a 3-day pass');
  // "once": null = a cheaper license without a confirmed price, so nothing starts "from" the next one
  assert.equal(priceText(getApp('luminar-neo')), '$259 once (All Platforms)');
  assert.equal(clause('luminar-neo'), ' costs $259 once (All Platforms) or $399 (Max)');
  assert.match(cost('luminar-neo'), /^Luminar Neo costs \$259 once \(All Platforms\) or \$399 \(Max\) .* regular prices; .* Desktop Only license costs less\.$/);
  const app = structuredClone(getApp('luminar-neo'));
  delete app.pricing.tiers.find((t) => t.name === 'Desktop Only').once;
  assert.equal(priceText(app), 'from $259 once');
  assert.deepEqual(validateApp(getApp('luminar-neo'), 'luminar-neo.json'), []);
});

test('without a monthly price the page says what is stored', () => {
  const app = (pricing, more = {}) => ({ name: 'Thing', category: 'productivity', priceMonthly: null, pricing: { checkedOn: '2026-12-22', ...pricing }, ...more });
  const row = (name, once) => ({ name, monthly: null, annualPerMonth: null, per: 'flat', once });
  const cases = [
    [{ unit: 'one-time', once: 9 }, '$9 once', /costs \$9 once/],
    [{ unit: 'one-time', native: '$9 once', plan: 'First benchmark' }, '$9 once', /costs \$9 once \(First benchmark, checked/],
    [{ unit: 'one-time', native: '$5 once', basis: 'one-time pass for 30 days', plan: 'Pass' }, '$5 once for 30 days', /costs \$5 once for 30 days \(Pass,/],
    [{ unit: 'one-time', basis: 'one-time pass for 30 days', plan: 'Pass', tiers: [row('Day', 2), row('Pass', 5)] }, '$5 once for 30 days', /from \$2 \(Day\) to \$5 \(Pass\)/],
    [{ unit: 'one-time', tiers: [row('Mac', 20), row('Phone', 10)] }, 'from $10 once', /from \$10 \(Phone\) to \$20 \(Mac\)/],
    [{ unit: 'one-time', native: 'IDR 25.000', basis: 'one-time credit pack', currency: 'IDR', plan: 'Boost' }, 'IDR 25.000 once', /sells one-time credit packs: Boost costs IDR 25\.000/],
    [{ unit: 'one-time', native: 'one-time' }, 'one-time purchase', /sold as a one-time purchase/],
    [{ unit: 'custom', basis: 'custom quote' }, 'price on request', /quotes them on request/],
    [{ unit: 'usage', basis: 'usage based', native: '$0.10/GB of documents' }, '$0.10/GB of documents', /bills by usage: \$0\.10\/GB of documents \(checked/],
    [{ unit: 'usage', native: '0.07 USD per conversion' }, '$0.07 per conversion', /bills by usage: \$0\.07 per conversion/],
    [{ unit: 'usage', basis: 'usage-based', native: 'usage-based' }, 'charged by use', /bills by usage/],
    [{ unit: 'usage', basis: 'transaction fee' }, 'a fee on each sale', /charges a fee on each sale/],
    [{ unit: 'flat', native: '4,800 USD a year', basis: 'annual platform fee plus usage' }, '$4,800 a year', /costs \$4,800 a year plus usage/],
    [{ unit: 'flat', tiers: [{ name: 'Pro', monthly: 29, annualPerMonth: 20 }, { name: 'Team', monthly: 49 }] }, 'from $29/mo', /paid plans from \$29 a month/],
    [{ unit: 'flat' }, 'not confirmed', /no confirmed price/],
  ];
  for (const [pricing, text, answer] of cases) {
    assert.equal(priceText(app(pricing)), text);
    assert.match(costAnswer(app(pricing)), answer);
  }
  assert.equal(priceText({ ...app({ unit: 'custom', basis: 'quote' }), discontinued: 'shut down' }), 'gone');
  for (const a of live) assert.doesNotMatch(priceText(a), /varies|undefined|null|NaN|\?/, a.slug);
});

test('a price that exists only with yearly billing says so, with the yearly amount when it is known', () => {
  const app = (price, tier = {}, pricing = {}) => ({ name: 'Thing', category: 'productivity', priceMonthly: price, pricing: { unit: 'flat', plan: 'Pro', tiersCheckedOn: '2026-12-22', tiers: [{ name: 'Pro', monthly: null, annualPerMonth: price, per: 'flat', ...tier }], ...pricing } });
  const cases = [
    [app(8.25), '$8.25/mo, billed yearly ($99)', '$8.25 a month, billed yearly at $99 (Pro,'],
    [app(16.58), '$16.58/mo, billed yearly ($199)', '$16.58 a month, billed yearly at $199 (Pro,'],
    [app(7.49), '$7.49/mo, billed yearly ($89.88)', 'billed yearly at $89.88 (Pro,'],
    // The stored yearly price wins over twelve times the rounded one.
    [app(3, { notes: '$35.99 billed annually.' }), '$3/mo, billed yearly ($35.99)', 'billed yearly at $35.99 (Pro,'],
    // Not known to the cent, and fields that disagree: no amount.
    [app(4.13), '$4.13/mo, billed yearly', '$4.13 a month, billed yearly (Pro,'],
    [app(4.7, { notes: '$56 a year.' }), '$4.70/mo, billed yearly', '$4.70 a month, billed yearly (Pro,'],
    [app(9.22, {}, { convertedFrom: 'EUR' }), 'about $9.22/mo, billed yearly', 'about $9.22 a month, billed yearly (Pro, billed in euros,'],
  ];
  for (const [a, text, answer] of cases) {
    assert.equal(priceText(a), text);
    assert.ok(costAnswer(a).includes(answer), costAnswer(a));
  }
  // The saving is the amount the vendor bills; a monthly price stays as it was.
  assert.equal(yearlyText(app(16.58)), '199');
  assert.equal(yearlyText(app(24, { monthly: 24, annualPerMonth: 20 })), '288');
  assert.equal(priceText(app(24, { monthly: 24, annualPerMonth: 20 })), '$24/mo');
  // The meta description keeps its words.
  assert.equal(priceClause(app(8.25)), ' costs $8.25 a month billed yearly');
});

test('lists print the price text of the app page, never "varies"', () => {
  for (const a of allApps()) {
    const text = priceText(a);
    assert.equal(listPrice(a), text === 'not confirmed' ? 'price not confirmed' : text, a.slug);
    for (const t of [listPrice(a), listPrice(a, { short: true })]) assert.doesNotMatch(t, /varies|undefined|null|NaN|no fixed price/, a.slug);
    if (a.priceMonthly == null) assert.equal(listPrice(a, { short: true }), listPrice(a), a.slug);
  }
  assert.equal(listPrice(getApp('bettertouchtool')), 'from $15 once');
  assert.equal(listPrice(getApp('greenhouse')), 'price on request');
  assert.equal(listPrice(getApp('customer-io')), 'charged by use');
  for (const file of ['src/pages/[slug].astro', 'src/pages/alternative/[slug].astro', 'src/pages/account.astro', 'src/pages/post-a-build.astro', 'src/pages/builds/[user]/[slug].astro']) {
    assert.match(readFileSync(file, 'utf8'), /listPrice\((?:app|r|a)\b/, file);
  }
});

test('what a buyer has to know stands next to the price', () => {
  assert.match(freeAnswer(getApp('litmaps')), /With an academic email it costs \$12\.50 a month/);
  assert.match(freeAnswer(getApp('connecteam')), /for the first 30 users, then \$1 a user/);
  assert.match(freeAnswer(getApp('genially')), /Paid plans start at about \$11 .*about \$6\.41 a month billed yearly \(Pro, price in Europe/);
  assert.match(freeAnswer(getApp('formstack-forms')), /Paid plans start at \$99 a month.*\(Forms\)/);
  assert.match(freeAnswer(getApp('tweet-hunter')), /the Entry plan at \$49 a month \(without AI writing\)/);
  // only the plan that is a conversion says so
  const mixed = structuredClone(getApp('pdf-expert'));
  mixed.pricing.tiers[0].convertedFrom = 'EUR';
  assert.match(costAnswer(mixed), /\(Essential, billed in euros\); Pro costs \$6\.67 a month, billed yearly at \$79\.99 \(checked /);
  assert.match(costAnswer(getApp('macwhisper')), /^MacWhisper costs about \$74 once \(MacWhisper Pro direct, billed in euros, checked 2026-12-23\)/);
});

test('converted prices from $10 up are whole dollars after "about", the same on app pages, lists and guides', () => {
  const jamie = getApp('jamie');
  assert.match(costAnswer(jamie), /about \$27 a month, or about \$22 a month billed yearly/);
  assert.equal(priceText(jamie), 'about $27/mo');
  assert.equal(listPrice(jamie, { short: true }), 'about $27/mo');
  assert.equal(monthlyText(jamie, { year: true }), 'about $27/mo, or about $22/mo billed yearly');
  for (const a of allApps().filter((x) => !isGone(x) && !isRepurposed(x))) {
    const said = [costAnswer(a), freeAnswer(a), priceText(a), priceClause(a), listPrice(a, { short: true }), hasLivePrice(a) ? monthlyText(a, { year: true }) : '', a.pricing?.convertedFrom ? (a.pricing.tiers ?? []).map((t) => t.limits).join(' ') : ''].join(' ');
    assert.doesNotMatch(said, /about \$[\d,]*\d\d\.\d/, a.slug);
    // Rounding may not make two different prices of one plan look the same.
    for (const t of a.pricing?.tiers ?? []) {
      if (!(t.convertedFrom ?? a.pricing.convertedFrom) || !(t.monthly > 0) || !(t.annualPerMonth > 0) || t.monthly === t.annualPerMonth) continue;
      assert.notEqual(wholeUsd(t.monthly), wholeUsd(t.annualPerMonth), `${a.slug} ${t.name}`);
    }
  }
});

test('a longer price takes the room of the words before it on alternatives pages, never the other way round', () => {
  const head = (slug) => altHead(getApp(slug), { name: 'Thing', seoName: 'Thing', free: 4, paid: 8, checked: null }).description;
  assert.equal(head('airtable'), '12 Thing alternatives: 4 free and open-source picks and 8 paid tools, each with its pricing and our verdict. Airtable itself costs $24 per collaborator a month.'.replace('Airtable itself', 'Thing itself'));
  assert.match(head('headspace'), /from the directory, each with its pricing and our verdict\. Thing itself costs \$12\.99\/mo\.$/);
  assert.match(head('surveymonkey'), /8 paid tools, with prices and verdicts\. Thing itself costs \$149 a month \(the \$25\/mo yearly rate only in the US, UK and Australia\)\.$/);
});

test('a list sorts by the price its rows show', () => {
  for (const a of allApps()) {
    const text = listPrice(a, { short: true });
    const spend = listSpend(a);
    const shown = isGone(a) || isRepurposed(a) ? null : text.match(/^(?:from )?(?:about )?\$([\d,.]*\d)\/mo/)?.[1];
    assert.equal(spend == null, shown == null, `${a.slug}: ${text}`);
    if (shown) assert.ok(Math.abs(Number(shown.replace(/,/g, '')) - spend.amount) <= (/about /.test(text) ? 0.5 : 0.001), `${a.slug}: ${text}`);
  }
  assert.deepEqual(listSpend(getApp('auphonic')), { amount: 13, perSeat: false });
  assert.deepEqual(listSpend(getApp('hiver')), { amount: 35, perSeat: true });
  assert.equal(listSpend(getApp('bettertouchtool')), null);
  assert.equal(listPrice(getApp('uservoice'), { short: true }), '$1,200/mo');
});

test('no plan table has two rows with the same name', () => {
  for (const app of allApps()) {
    const names = (app.pricing?.tiers ?? []).map((t) => t.name.trim().toLowerCase());
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], app.slug);
  }
});

test('a yearly amount in a condition is not repeated next to the yearly price', () => {
  assert.match(cost('surveymonkey'), /costs \$149 a month \(Standard, yearly price only in the US, UK and Australia, checked [\d-]+\), or \$25 a month billed yearly/);
  assert.match(clause('surveymonkey'), /\$149 a month \(the \$25\/mo yearly rate only in the US, UK and Australia\)/);
  assert.equal((freeAnswer(getApp('surveymonkey')).match(/\$25\b/g) ?? []).length, 1);
});

test('a price list in euros with bills in the local currency is "listed in euros"', () => {
  assert.match(cost('llm-pulse'), /listed in euros/);
  assert.doesNotMatch(cost('llm-pulse') + freeAnswer(getApp('llm-pulse')), /billed in/);
  const bad = structuredClone(getApp('llm-pulse'));
  delete bad.pricing.convertedFrom;
  assert.ok(validateApp(bad, 'llm-pulse').some((e) => /chargedLocally/.test(e)));
});

test('a price per member is multiplied by the team size', () => {
  for (const slug of ['littlebird', 'meshy', 'letterboxd']) assert.equal(listSpend(getApp(slug)).perSeat, true, slug);
});

test('a price from somebody else\'s page says whose and links it', () => {
  const reported = allApps().filter((a) => reportedBy(a));
  assert.ok(reported.length >= 5);
  for (const app of reported) {
    const p = app.pricing;
    const month = new Date(`${p.checkedOn}T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    assert.ok(p.priceNote.endsWith(` in ${month}.`), app.slug);
    assert.ok(!new URL(p.source).hostname.endsWith(app.domain), app.slug);
    assert.ok(costAnswer(app).includes(p.priceNote), app.slug);
  }
  assert.equal(reportedBy(getApp('sejda-web')), null);
  assert.match(readFileSync('src/pages/[slug].astro', 'utf8'), /\{reportedBy\(app\)\}\{' '\}<a href=\{app\.pricing\.source\}/);
});
