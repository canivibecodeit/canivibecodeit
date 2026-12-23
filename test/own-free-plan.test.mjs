/* An app's own free plan is a fact about the app, not one of its
   alternatives (ownFreePlan). Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ALT_PRODUCT_PAGE_MIN, ALTERNATIVES_PAGE_MIN, allApps, alternativeProducts, appsWithAlternativesPage, getApp, getProduct, isOnSale, monthlySpend, ownFreePlanPick, productSlug, productsWithPage, sortedAlternatives } from '../src/lib/apps.js';
import { sameProduct } from '../src/lib/alt-page.js';
import { OWN_PLAN_REDIRECTS, PATH_REDIRECTS, pathRedirectTarget } from '../src/lib/path-redirects.js';
import { ownFreePlanLine, ownPlanOf } from '../src/lib/plan-facts.js';
import { validateApp } from '../src/lib/validate-app.js';

test('the own free plan is in no list and no count of alternatives', () => {
  const canva = getApp('canva');
  assert.equal(ownFreePlanPick(canva).name, 'Canva Free');
  assert.equal(sortedAlternatives(canva).length, canva.alternatives.length - 1);
  for (const app of allApps()) assert.ok(!sortedAlternatives(app).some((a) => a.ownFreePlan), app.slug);
});

test('it is shown as a fact with its limits', () => {
  assert.match(ownFreePlanLine(getApp('canva')), /^Canva has its own free plan: 5 GB storage .+\. Checked \d{4}-\d{2}-\d{2}\.$/);
  // no limits in the plan data: the description of the entry
  assert.match(ownFreePlanLine(getApp('photopea-premium'), 'Photopea'), /^Photopea has its own free plan\. The same editor/);
  assert.match(ownFreePlanLine(getApp('raycast-pro')), /^Raycast Pro is a paid plan, but there is also a free one: /);
  assert.match(ownFreePlanLine(getApp('raycast-pro'), 'Raycast'), /^Raycast has its own free plan: /);
  assert.equal(ownFreePlanLine(getApp('moz-pro')), null);
  for (const app of allApps().filter(ownFreePlanPick)) {
    assert.doesNotMatch(ownFreePlanLine(app), /undefined|null|\.\.|;\.| \.| {2}|: no /i, app.slug);
  }
});

test('no page is lost: the page rule counts the whole curated list', () => {
  for (const app of allApps()) {
    assert.equal(appsWithAlternativesPage().includes(app), app.alternatives.length >= ALTERNATIVES_PAGE_MIN, app.slug);
  }
  for (const app of appsWithAlternativesPage()) assert.ok(sortedAlternatives(app).length >= 2, app.slug);
});

test('every free entry that is the app itself is marked, except editions you host yourself', () => {
  const HOSTED_BY_YOU = ['convex', 'inbox-zero', 'invoice-ninja', 'n8n-cloud'];
  const apps = allApps();
  const open = apps.filter((app) => app.alternatives.some((a) => a.type === 'free' && !a.ownFreePlan && sameProduct(app, a, apps))).map((a) => a.slug);
  assert.deepEqual(open, HOSTED_BY_YOU);
});

test('the validator takes ownFreePlan only as true and only on a free entry', () => {
  const base = structuredClone(getApp('canva'));
  const problems = (v, type) => {
    const app = structuredClone(base);
    const pick = app.alternatives.find((a) => a.ownFreePlan);
    pick.ownFreePlan = v;
    if (type) pick.type = type;
    return validateApp(app).filter((p) => p.includes('ownFreePlan'));
  };
  assert.deepEqual(problems(true), []);
  assert.equal(problems(false).length, 1);
  assert.equal(problems('yes').length, 1);
  assert.equal(problems(true, 'open-source').length, 1);
});

test('titles and descriptions count what the page lists', () => {
  const app = readFileSync('src/pages/[slug].astro', 'utf8');
  const alts = readFileSync('src/pages/[slug]/alternatives.astro', 'utf8');
  assert.match(app, /noVerdictTitle\(app, hasAltPage \? alternatives\.length : 0\)/);
  assert.match(alts, /const n = alternatives\.length;/);
  assert.match(alts, /legacyAltHead\(searchLabel, seoName, n\)/);
  assert.match(alts, /altHead\(app, \{ name: searchLabel, seoName, free: n, paid: paid\.length/);
});

test('a tool page does not count the app whose own free plan the tool is', () => {
  // the same number as counting the free picks of every app
  const listed = new Map();
  for (const app of allApps()) {
    for (const slug of new Set(sortedAlternatives(app).map((a) => productSlug(a.name, a.url)))) listed.set(slug, (listed.get(slug) ?? 0) + 1);
  }
  for (const p of alternativeProducts()) assert.equal(p.pairings.length, listed.get(p.slug) ?? 0, p.slug);
  for (const app of allApps().filter(ownFreePlanPick)) {
    const pick = ownFreePlanPick(app);
    const p = getProduct(productSlug(pick.name, pick.url));
    assert.equal(p.ownApp, app, app.slug);
    assert.ok(!p.pairings.some((x) => x.app === app), app.slug);
    assert.equal(p.spendMonthly, Math.round(p.pairings.reduce((s, x) => s + (isOnSale(x.app) ? monthlySpend(x.app) : 0), 0)), app.slug);
  }
  assert.equal(getProduct('ghost').ownApp, null);
});

test('a tool page that falls away with its own app leads to that app, and comes back by itself', () => {
  const pages = new Set(productsWithPage().map((p) => p.slug));
  const url = (path) => new URL(path, 'https://canivibecodeit.com');
  for (const p of alternativeProducts()) {
    if (!p.ownApp || pages.has(p.slug) || p.pairings.length + 1 < ALT_PRODUCT_PAGE_MIN) continue;
    assert.equal(OWN_PLAN_REDIRECTS[`/alternative/${p.slug}`], `/${p.ownApp.slug}`, p.slug);
  }
  for (const [from, to] of Object.entries(OWN_PLAN_REDIRECTS)) {
    const slug = from.slice('/alternative/'.length);
    assert.equal(getProduct(slug)?.ownApp?.slug, to.slice(1), from);
    assert.ok(!(from in PATH_REDIRECTS) && !(to in PATH_REDIRECTS), from);
    // one hop, also with a trailing slash, and only while there is no page
    for (const path of [from, `${from}/`]) assert.equal(pathRedirectTarget('GET', url(path), Date.now(), () => []), to);
    assert.equal(pathRedirectTarget('GET', url(from), Date.now(), () => [{ slug }]), null);
    assert.equal(pathRedirectTarget('GET', url(from)), pages.has(slug) ? null : to);
  }
});

test('the tool page names the own app in one line', () => {
  assert.deepEqual(ownPlanOf(getApp('adobe-express')), { lead: 'It is also the free plan of', name: 'Adobe Express' });
  assert.deepEqual(ownPlanOf(getApp('spark-premium')), { lead: 'Its paid plan is', name: 'Spark Premium' });
  assert.equal(ownPlanOf(null), null);
});
