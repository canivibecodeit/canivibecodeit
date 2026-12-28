/* Rules for "Is X free?", "How much does X cost?" and "Is there an open-source
   alternative?" that a visitor would notice when they break. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { allApps, ALTERNATIVES_PAGE_MIN, getApp, hasLivePrice, licenseKind, limitedLicense, openCodeText, pickText, projectText, sortedAlternatives } from '../src/lib/apps.js';
import { openSourceAnswer } from '../src/lib/app-faq.js';
import { cheapestPlan, costAnswer, tableDays, freeAnswer, isConverted, monthlyText, needsPriceClause, olderFreeAnswer, priceClause, priceSentence, priceText } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

const plan = (name, monthly, annualPerMonth = null, more = {}) => ({ name, monthly, annualPerMonth, per: 'flat', limits: null, notes: null, ...more });
const make = (freeTierCaps, tiers, pricing = {}, more = {}) => ({
  slug: 'thing', name: 'Thing', category: 'notes', priceMonthly: null, alternatives: [], priorArt: [],
  pricing: { freeTierCaps, tiers, tiersCheckedOn: '2026-12-22', checkedOn: '2026-12-22', unit: 'flat', basis: 'monthly', native: '', ...pricing }, ...more,
});
const oss = (app) => {
  const picks = sortedAlternatives(app);
  return openSourceAnswer(app, { picks, hasAltPage: picks.length >= ALTERNATIVES_PAGE_MIN });
};

test('rule A: another module or product in the table is never the cheapest plan', () => {
  for (const [slug, name] of Object.entries({
    timetac: 'Time & Attendance Essential', 'spotify-premium': 'Premium Individual', emailoctopus: 'Pro', webflow: 'Site Basic', brandwell: 'RankWell Essentials',
    buzzsprout: 'Audio, 1 podcast', woodpecker: 'Email', 'quicken-classic-deluxe': 'Classic Deluxe',
  })) assert.equal(cheapestPlan(getApp(slug)).name, name, slug);
  assert.match(freeAnswer(getApp('timetac')), /at \$6 per user a month, .* add a base fee of \$25 a month, or \$20 billed yearly\. Checked/);
});

test('rule B: a way in without a subscription is named next to the subscriptions', () => {
  const app = make('no free tier', [plan('Pay As You Go', null, null, { rate: '$10 per hour of audio' }), plan('Core', 25)]);
  const say = 'Without a subscription, it costs $10 per hour of audio (Pay As You Go).';
  assert.equal(freeAnswer(app), `No, Thing has no free plan. ${say} Subscriptions start at $25 a month (Core). Checked 2026-12-22.`);
  assert.equal(costAnswer({ ...app, priceMonthly: 25 }), `Thing costs $25 a month (Core, checked 2026-12-22). ${say}`);
  // no headline price: the rate comes first, and only once
  assert.equal(costAnswer(app), 'Thing costs $10 per hour of audio without a subscription (Pay As You Go); subscriptions start at $25 a month (Core, checked 2026-12-22).');
  // found by its name or text, with the price of the pack, or without any price
  const pack = make('no free tier', [plan('Pay as you go', null, null, { once: 11 }), plan('Core', 25)]);
  assert.match(freeAnswer(pack), /Without a subscription, it costs \$11 once \(Pay as you go\)\. Subscriptions start at \$25/);
  const none = make('no free tier', [plan('Credits', null, null, { limits: 'No monthly fee; credits.' }), plan('Core', 25)]);
  assert.match(freeAnswer(none), /It can also be paid by use, without a subscription \(Credits\)\. Subscriptions/);
  // a free plan that goes on after its free amounts
  const flex = make('250 profiles', [plan('Flex', 0, 0, { rate: '$0.02 per profile' }), plan('Premium', null, 1000)]);
  assert.match(freeAnswer(flex), /^Yes, Thing has a free plan \(Flex\): 250 profiles\. Above the free amounts, Flex costs \$0\.02 per profile\. Subscriptions start at \$1,000/);
  // a plain free plan and an add-on are no such row
  for (const t of [plan('Free', 0), plan('Pay as you go', null, null, { kind: 'add-on' }), plan('Extra credits', null, null, { limits: 'Pay as you go.' })]) {
    assert.doesNotMatch(costAnswer(make('no free tier', [t, plan('Core', 25)])), /subscription|by use/i, t.name);
  }
});

test('rule B, all apps: no answer leaves such a row out', () => {
  for (const app of allApps()) {
    if (app.productChangedOn || !(app.pricing?.tiers ?? []).some((t) => t.rate)) continue;
    for (const a of [costAnswer(app), freeAnswer(app)]) if (a) assert.ok(a.includes(app.pricing.tiers.find((t) => t.rate).rate), `${app.slug}: ${a}`);
  }
  assert.equal(priceText(getApp('greptile')), '$1 per credit');
  assert.match(priceSentence(getApp('customer-io')), /^Customer\.io costs \$0\.02 per active profile/);
});

test('rule C: "unlimited" never stands alone when a limit has no number', () => {
  const free = (caps) => freeAnswer(make(caps, [plan('Free', 0), plan('Pro', 9)]));
  assert.match(free('1 member; a light quota, no number published; unlimited edits'), /: 1 member; a light quota, no number published; unlimited edits\. Paid/);
  assert.match(free('3 projects; storage limit not published'), /: 3 projects\. Paid/);
  for (const slug of ['devin', 'windsurf']) assert.match(freeAnswer(getApp(slug)), /a light quota for the AI agent, no number published; unlimited/, slug);
  assert.match(freeAnswer(getApp('vercel')), /\(Hobby\): for non-commercial projects only; /);
});

test('rule D: open code behind a hosted plan is one field, read by the card and the answer', () => {
  assert.equal(openCodeText({ license: 'MIT' }), 'Hosted; its code is open under MIT.');
  assert.equal(openCodeText({ part: 'the plugin', license: 'GPL-3.0', closed: 'the hosted plan' }), 'The plugin is open source under GPL-3.0; the hosted plan is not.');
  assert.equal(openCodeText({ part: 'the Mac and iPhone apps', license: 'Apache-2.0' }), 'Hosted; the Mac and iPhone apps are open source under Apache-2.0.');
  assert.match(openCodeText({ license: 'AGPL-3.0 with Commons Clause' }), /^Hosted; its code is public under AGPL-3\.0 with Commons Clause, which limits/);
  const pick = (name, openCode) => ({ name, url: `https://${name.split(' ')[0].toLowerCase()}.example`, type: 'free', desc: 'A tool.', facts: { license: 'proprietary-free' }, ...(openCode && { openCode }) });
  const say = (picks, more = {}) => openSourceAnswer({ ...make('', []), ...more }, { picks, hasAltPage: false });
  assert.equal(say([pick('Base Free', { license: 'MIT' }), pick('Shut Free')]), 'Yes, in part: Base (MIT) is open source; the pick here is its hosted free plan. Closed source: Shut Free.');
  assert.equal(say([pick('Graph', { part: 'the web interface', closed: 'the search engine behind it' })]), 'Only in part: the web interface of Graph is open source; the search engine behind it is not.');
  assert.equal(say([pick('Office Free', { license: 'AGPL-3.0 with Commons Clause' })]), 'Not among the picks on this page. The code of Office (AGPL-3.0 with Commons Clause) is public, under a licence that limits how it may be used.');
  assert.equal(say([], { openCode: { url: 'https://github.com/x/thing', license: 'MIT' } }), 'Yes: Thing itself is open source (MIT), at github.com/x/thing.');
  assert.match(pickText(getApp('airtable').alternatives.find((p) => p.name === 'Baserow Free')), / Hosted; its code is open under MIT\.$/);
  for (const slug of ['airtable', 'smartsuite']) assert.match(oss(getApp(slug)), /^Yes, in part: Baserow \(MIT\) and Teable \(AGPL-3\.0\) are open source; the picks here are their hosted free plans\. /, slug);
  for (const slug of ['connected-papers', 'litmaps', 'researchrabbit', 'scite', 'klaviyo', 'mailerlite', 'weweb']) assert.match(oss(getApp(slug)), /^Only in part: the /, slug);
  for (const slug of ['gather-town', 'kumospace']) assert.match(oss(getApp(slug)), /The code of WorkAdventure \(AGPL-3\.0 with Commons Clause\) is public/, slug);
  for (const slug of ['erpnext', 'svix']) assert.match(oss(getApp(slug)), /^Yes: \w+ itself is open source \(/, slug);
  for (const slug of ['eqmac', 'composio']) assert.match(oss(getApp(slug)), /^Only in part: /, slug);
  // the same product says the same thing on every page
  const seen = new Map();
  for (const app of allApps()) for (const p of app.alternatives ?? []) {
    const code = JSON.stringify(p.openCode ?? null);
    if (seen.has(p.name)) assert.equal(code, seen.get(p.name), `${app.slug}: ${p.name}`);
    seen.set(p.name, code);
  }
});

test('rule D: the validator sends a claim in the text to the field', () => {
  const app = structuredClone(getApp('airtable'));
  const base = app.alternatives.find((p) => p.name === 'Baserow Free');
  const errors = () => validateApp(app, 'airtable.json').join('\n');
  assert.equal(errors(), '');
  base.desc = 'A table. Hosted; the code is open under MIT.';
  assert.match(errors(), /says that code is open: use openCode/);
  base.desc = 'A table; free, but not open source.';
  assert.equal(errors(), '');
  base.openCode = { closed: 'the service', stars: 3 };
  assert.match(errors(), /unknown key "stars"[\s\S]*closed needs part[\s\S]*needs a license/);
});

test('rule E: a tool whose licence limits use is never called open source, and says so', () => {
  const nocodb = { name: 'NocoDB', url: 'https://github.com/nocodb/nocodb', desc: 'No-code database.' };
  assert.equal(projectText(nocodb), 'No-code database; the Sustainable Use License limits how it may be used.');
  assert.equal(projectText({ ...nocodb, url: 'https://github.com/x/y' }), 'No-code database.');
  let n = 0;
  for (const app of allApps()) {
    for (const p of app.priorArt ?? []) {
      if (!limitedLicense(p)) continue;
      n += 1;
      assert.doesNotMatch(`${p.desc} ${p.status ?? ''}`, /open[- ]source/i, `${app.slug}: ${p.name}`);
    }
    // the same tool as a pick has a licence that limits use too
    for (const p of app.alternatives ?? []) if (limitedLicense({ url: p.url })) assert.equal(licenseKind(p.facts?.license ?? null), 'limited', `${app.slug}: ${p.name}`);
  }
  assert.ok(n > 50);
  for (const slug of ['airtable', 'smartsuite', 'equals', 'rows']) assert.match(oss(getApp(slug)), /NocoDB \([^)]*; the Sustainable Use License limits how it may be used\)/, slug);
});

test('"Is X free?" on pages with an older table opens with the answer', () => {
  const say = (freeTier, name = 'Thing') => olderFreeAnswer({ ...make(undefined, [], { freeTier, tiers: undefined }), name });
  assert.equal(say('No free plan; 7-day trial.'), 'No, Thing has no free plan; 7-day trial.');
  assert.equal(say('A 7-day trial of everything.'), 'No, Thing has no free plan, only a 7-day trial of everything.');
  assert.equal(say('There is no free plan.'), 'No, there is no free plan.');
  assert.equal(say('The free plan covers 3 pages.'), 'Yes. The free plan covers 3 pages.');
  assert.equal(say('The free plan covers 3 pages.', 'Thing Pro'), 'No, Thing Pro is a paid plan, but there is also a free one. The free plan covers 3 pages.');
  assert.equal(say('One file can be saved; the rest is paid.'), 'In part. One file can be saved; the rest is paid.');
  for (const app of allApps()) if (app.pricing?.freeTier) assert.match(olderFreeAnswer(app), /^(?:Yes|No|In part)[.,] /, app.slug);
  assert.match(olderFreeAnswer(getApp('linktree')), /Paid plans start at \$8 a month/);
});

test('small wording: trials that cost money, own-name plans, brackets, full stops', () => {
  assert.match(freeAnswer(getApp('webinarjam')), /only a 14-day trial for \$1 that needs a card\. /);
  assert.match(freeAnswer(getApp('ynab')), /\. It costs \$14\.99 a month/);
  assert.match(freeAnswer(getApp('metricool')), /\(Starter, 5 brands\)/);
  assert.match(freeAnswer(getApp('homebase')), /\$30 per location a month/);
  assert.match(freeAnswer(getApp('motion')), /One person pays \$49 a month, or \$29 billed yearly\./);
  for (const app of allApps()) for (const a of [freeAnswer(app), app.discontinued ? null : costAnswer(app)]) if (a) {
    assert.doesNotMatch(a, /\([^()]*\([^()]*\)[^()]*\)/, app.slug);
    assert.doesNotMatch(a, /["”]\.|\.\.|undefined|null| {2}/, app.slug);
  }
});

test('check dates: every price carries the day it was read', () => {
  const at = (checkedOn, tiersCheckedOn, tiers, more = {}) => costAnswer(make('no free tier', tiers, { checkedOn, tiersCheckedOn, ...more }, { priceMonthly: 22 }));
  const table = [plan('Pro', 22, 15), plan('Teams', 93, 65)];
  assert.equal(at('2026-12-22', '2026-08-14', table), 'Thing costs $22 a month (Pro, checked 2026-12-22), or $15 a month billed yearly (checked 2026-08-14). The top listed price is Teams at $93 a month (checked 2026-08-14).');
  // one day, named once; and the same when the table is the newer reading
  const once = 'Thing costs $22 a month, or $15 a month billed yearly (Pro, checked 2026-12-22). The top listed price is Teams at $93 a month.';
  assert.equal(at('2026-12-22', '2026-12-22', table), once);
  assert.equal(at('2026-08-14', '2026-12-22', table), once);
  // a figure that is not in the newer table keeps its own day
  assert.match(at('2026-08-14', '2026-12-22', [plan('Big', 60), plan('Teams', 93)]), /^Thing costs \$22 a month \(checked 2026-08-14\)\. The top .* \(checked 2026-12-22\)\.$/);
  // a cheaper plan and the headline, each with its day
  assert.match(at('2026-12-22', '2026-08-14', [plan('Mini', 9), ...table]), /^Thing has paid plans from \$9 a month \(Mini, checked 2026-08-14\); Pro costs \$22 a month \(checked 2026-12-22\), or \$15 a month billed yearly \(checked 2026-08-14\)\. /);
  // a day never moves to a figure of the older table
  for (const app of allApps()) {
    const p = app.pricing ?? {};
    if (app.discontinued || p.tiersPricesUpdatedOn || !(p.checkedOn > p.tiersCheckedOn)) continue;
    const top = costAnswer(app).match(/The top listed price is .*?\.(?= |$)(?! )/)?.[0] ?? costAnswer(app).match(/The top listed price is [^)]*(?:\([^)]*\))?[^)]*\([^)]*checked [\d-]+\)/)?.[0];
    if (top) assert.doesNotMatch(top, new RegExp(p.checkedOn), app.slug);
    if (/The top listed price/.test(costAnswer(app)) && app.priceMonthly != null) assert.match(costAnswer(app).split('The top listed price')[1], new RegExp(`checked ${p.tiersCheckedOn}`), app.slug);
  }
});

test('a price read later than its table carries its own day', () => {
  const later = (t, ...updatedPrices) => ({ ...t, updatedPrices });
  const at = (tiers, more = {}) => make('no free tier', tiers, { checkedOn: '2026-12-22', tiersCheckedOn: '2026-08-14', tiersPricesUpdatedOn: '2026-12-22', ...more }, { priceMonthly: 22 });
  const teams = plan('Teams', 93, 65);
  // both prices of the plan read later, the top plan not
  assert.equal(costAnswer(at([later(plan('Pro', 22, 15), 'monthly', 'annualPerMonth'), teams])), 'Thing costs $22 a month, or $15 a month billed yearly (Pro, checked 2026-12-22). The top listed price is Teams at $93 a month (checked 2026-08-14).');
  // the other way round: after two days in one sentence, the next one says its own
  assert.equal(costAnswer(at([plan('Pro', 22, 15), later(teams, 'monthly')])), 'Thing costs $22 a month (Pro, checked 2026-12-22), or $15 a month billed yearly (checked 2026-08-14). The top listed price is Teams at $93 a month (checked 2026-12-22).');
  // a cheaper plan in front of the headline
  assert.match(costAnswer(at([later(plan('Mini', 9), 'monthly'), plan('Pro', 22), teams])), /^Thing has paid plans from \$9 a month \(Mini\); Pro costs \$22 a month \(checked 2026-12-22\)\. The top .* \(checked 2026-08-14\)\.$/);
  // one plan in two rows, a monthly and a yearly one: each row keeps its own mark
  const two = (first, second) => costAnswer(at([first(plan('Pro Monthly', 22)), second(plan('Pro Yearly', null, 15))]));
  const [monthly, yearly, not] = [(t) => later(t, 'monthly'), (t) => later(t, 'annualPerMonth'), (t) => t];
  assert.equal(two(monthly, yearly), 'Thing costs $22 a month, or $15 a month billed yearly (Pro, checked 2026-12-22).');
  assert.equal(two(not, yearly), 'Thing costs $22 a month, or $15 a month billed yearly (Pro, checked 2026-12-22).');
  assert.equal(two(monthly, not), 'Thing costs $22 a month (Pro, checked 2026-12-22), or $15 a month billed yearly (checked 2026-08-14).');
  assert.equal(tableDays(at([teams]), 'verified'), 'plans and limits checked 2026-08-14 · latest price update 2026-12-22');
  assert.equal(tableDays(at([teams], { tiersPricesUpdatedOn: undefined }), 'verified'), 'verified 2026-08-14');
  // on every real page: no day in the answer that is not one of the entry's
  for (const app of allApps()) {
    const p = app.pricing ?? {};
    if (!p.tiersPricesUpdatedOn) continue;
    for (const [day] of (costAnswer(app) ?? '').matchAll(/(?<=checked )\d{4}-\d{2}-\d{2}/g)) assert.ok([p.checkedOn, p.tiersCheckedOn, p.tiersPricesUpdatedOn].includes(day), app.slug);
  }
});

test('the validator holds the later price day to its table', () => {
  const errors = (change) => { const app = structuredClone(getApp('cognito-forms')); change(app.pricing); return validateApp(app).join('\n'); };
  assert.equal(errors(() => {}), '');
  assert.match(errors((p) => { p.tiersPricesUpdatedOn = p.tiersCheckedOn; }), /must be later than tiersCheckedOn/);
  assert.match(errors((p) => { p.tiersPricesUpdatedOn = '2026-08-01'; }), /must be later than tiersCheckedOn/);
  assert.match(errors((p) => { p.tiersPricesUpdatedOn = 'December'; }), /must be "YYYY-MM-DD"/);
  assert.match(errors((p) => { delete p.tiersPricesUpdatedOn; }), /updatedPrices needs pricing\.tiersPricesUpdatedOn/);
  assert.match(errors((p) => { p.tiers.forEach((t) => delete t.updatedPrices); }), /needs a row with updatedPrices/);
  assert.match(errors((p) => { p.tiers.find((t) => t.updatedPrices).updatedPrices = ['once']; }), /must list prices this row has/);
});

test('a plan that is not on sale yet, or on offer, is labelled', () => {
  assert.match(costAnswer(getApp('anytype')), /Anytype for Business, Cloud-hosted at \$20 per user/);
  assert.doesNotMatch(costAnswer(getApp('scantoexcel')), /API/);
  assert.match(costAnswer(getApp('rankhog')), /\$99 per product a month \(Standard, promotional price/);
  const errors = (slug, change) => { const app = structuredClone(getApp(slug)); change(app.pricing.tiers); return validateApp(app).join('\n'); };
  assert.match(errors('anytype', (t) => { delete t.at(-1).kind; }), /not on sale yet: set kind "restricted"/);
  assert.match(errors('rankhog', (t) => { delete t[0].promo; }), /the price is an offer: set promo/);
  assert.equal(errors('rankhog', () => {}), '');
});

test('units: a host stays a host, a minimum of seats is priced per user', () => {
  assert.match(costAnswer(getApp('datadog')), /Enterprise at \$41 per host a month/);
  for (const slug of ['docusign', 'sembly-ai', 'imagineart']) assert.match(costAnswer(getApp(slug)), /per user a month \(at least \d seats/, slug);
  for (const app of allApps()) if (!app.discontinued && (app.pricing?.tiers ?? []).some((t) => /per host/i.test(t.limits ?? ''))) assert.doesNotMatch(costAnswer(app), /per user/, app.slug);
});

test('no page gives $0 or nothing as the price of something that costs money', () => {
  assert.equal(priceClause(getApp('openpte')), ' is sold as passes, from $3.99 (3-day pass) to $34.99 (60-day pass)');
  for (const app of allApps()) if (!app.discontinued && app.priceMonthly == null) assert.doesNotMatch(`${priceClause(app)} ${priceText(app)}`, /\$0(?:\/| |$)|null|NaN/, app.slug);
});

test('one price the buyer chooses, a plan open to everybody, a licence for good, a price per document', () => {
  assert.match(costAnswer(getApp('rocket-money')), /^Rocket Money has paid plans from \$7 a month \(Premium, you choose the price, usually \$7 to \$14, checked/);
  assert.match(costAnswer(getApp('connected-papers')), / \$6 a month, billed yearly at \$72 \(Academic, for academic and personal use/);
  assert.match(costAnswer(getApp('photoleap')), /It can also be bought once, for \$279\.99 \(Photoleap Pro Lifetime\)\./);
  assert.doesNotMatch(costAnswer(getApp('scantoexcel')), /bought once/, 'a pack of pages is no licence');
  const papers = { ...getApp('termsfeed'), pricing: { ...getApp('termsfeed').pricing, tiersCheckedOn: '2026-12-22', tiers: [{ name: 'One document', monthly: null, annualPerMonth: null, per: 'flat', limits: null, notes: null, rate: '$19, $29 or $89 per document' }] } };
  assert.match(costAnswer(papers), /^TermsFeed costs \$19, \$29 or \$89 per document \(checked/);
});

test('descriptions: a converted price says about, a yearly price says so, with the year it is billed at', () => {
  const lt = getApp('languagetool');
  assert.equal(isConverted(lt), true);
  assert.match(monthlyText(lt), /^about \$/);
  const app = make('no free tier', [plan('Silver', null, 4.17, { notes: 'billed $49.99/year.' })], {}, { priceMonthly: 4.17 });
  assert.equal(monthlyText(app, { year: true }), '$4.17/mo billed yearly ($49.99/yr)');
  assert.equal(monthlyText({ ...app, priceMonthly: 24, pricing: { ...app.pricing, tiers: [plan('Pro', 24)] } }, { year: true }), '$24/mo');
  // sold both ways: the real yearly bill, never twelve times the monthly price
  const both = (yearly, extra) => monthlyText({ ...app, priceMonthly: 24, pricing: { ...app.pricing, tiers: [plan('Pro', 24, yearly, extra)] } }, { year: true });
  assert.equal(both(19.99, { notes: '$239.88 billed yearly.' }), '$24/mo, or $239.88 billed yearly');
  assert.equal(both(13.33), '$24/mo, or $160 billed yearly');
  assert.equal(both(13.37), '$24/mo, or $13.37/mo billed yearly');
  assert.equal(both(24), '$24/mo');
  assert.equal(monthlyText(getApp('headspace'), { year: true }), '$12.99/mo, or $69.99 billed yearly');
  // the unit in the words of the answer, and commas from $1,000
  assert.equal(monthlyText(getApp('airtable'), { year: true }), '$24 per collaborator a month, or $240 billed yearly');
  assert.equal(monthlyText(getApp('homebase')), '$30 per location a month');
  assert.equal(monthlyText(getApp('uservoice'), { year: true }), '$1,200/mo, or $12,000 billed yearly');
  for (const a of allApps().filter(hasLivePrice)) {
    const unit = costAnswer(a).match(/ costs (?:existing customers )?(?:about )?\$[\d,.]+( per [a-zA-Z ]+?) a month/)?.[1];
    if (unit && !needsPriceClause(a)) assert.ok(monthlyText(a).includes(`${unit} a month`), `${a.slug}: ${monthlyText(a)}`);
    assert.doesNotMatch(monthlyText(a, { year: true }), /a year billed|\$\d{4}/, a.slug);
  }
});

test('one plan in two rows: the yearly bill is the one the yearly row has', () => {
  // The rates alone would give $15 for crouton and $72 for macrofactor.
  assert.equal(monthlyText(getApp('crouton'), { year: true }), '$1.99/mo, or $14.99 billed yearly');
  assert.equal(monthlyText(getApp('macrofactor'), { year: true }), '$11.99/mo, or $71.99 billed yearly');
  const two = (notes) => monthlyText(make('no free tier', [plan('Pro Monthly', 5, null, { notes: '$5/month.' }), plan('Pro Yearly', null, 3.33, { notes })], {}, { priceMonthly: 5 }), { year: true });
  assert.equal(two('$39.99/year.'), '$5/mo, or $39.99 billed yearly');
  assert.equal(two('billed yearly'), '$5/mo, or $40 billed yearly');
});

test('a table of passes is sold as passes, and the usual price is no offer', () => {
  const pass = (name, once) => plan(name, null, null, { once });
  const passes = make('no free tier', [pass('Day Pass', 2), pass('90-day pass', 12)], { unit: 'one-time' });
  assert.match(costAnswer(passes), /^Thing is sold as passes, from \$2 \(Day Pass\) to \$12 \(90-day pass\)/);
  assert.match(costAnswer(getApp('audiofetcher')), / is sold as passes, from /);
  const app = structuredClone(getApp('luminar-neo'));
  assert.deepEqual(validateApp(app, 'luminar-neo.json'), []);
  app.pricing.tiers.find((t) => t.name === 'Max').once = 199;
  assert.match(validateApp(app, 'luminar-neo.json').join(), /the note says the price is an offer/);
});

test('a note is left out when its prices are in the answer already', () => {
  const note = 'One person pays $49 a month.';
  const with49 = make('no free tier', [plan('Team', 29), plan('Solo', 49)], { priceNote: note });
  assert.doesNotMatch(costAnswer(with49), /One person/);
  assert.match(costAnswer(make('no free tier', [plan('Team', 29), plan('Big', 490)], { priceNote: note })), /One person pays \$49 a month\.$/);
  assert.match(freeAnswer(getApp('buttondown')), /^Yes, Buttondown has a free plan/);
});

test('an entry that still carries a dropped field passes the validator', () => {
  const app = structuredClone(allApps().find((a) => a.priorArt?.length && !limitedLicense(a.priorArt[0])));
  assert.deepEqual(validateApp(app), []);
  Object.assign(app, { appURL: `https://${app.domain}`, replacementScope: 'core loop', ongoingBurden: 'Updates.' });
  app.pricing.kind = 'fixed';
  app.priorArt[0].status = 'alive';
  assert.deepEqual(validateApp(app), []);
});
