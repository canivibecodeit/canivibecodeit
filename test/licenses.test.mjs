// Licences of the free picks: what an entry may call open source, blocks that
// only hold a licence, and that one product says the same on every page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allApps, alternativeProducts, getApp, isLicenseOnly, productSlug, verifiedText } from '../src/lib/apps.js';
import { validateApp } from '../src/lib/validate-app.js';

const entries = allApps().flatMap((app) => (app.alternatives ?? []).map((alt) => ({ app, alt })));
const sample = getApp('augment-code');
const problems = (change) => validateApp({
  ...sample,
  alternatives: sample.alternatives.map((a) => (a.name === 'Kilo Code' ? change(structuredClone(a)) : a)),
});
const withFacts = (facts) => problems((a) => ({ ...a, facts }));
const only = { license: 'MIT', sources: ['https://example.com/LICENSE'], checkedOn: '2026-12-22' };

test('a facts block may hold nothing but the licence, never half of the rest', () => {
  assert.deepEqual(withFacts(only), []);
  assert.ok(withFacts({ ...only, license: null }).length);
  assert.ok(withFacts({ ...only, setupBlocker: null }).length);
  assert.ok(withFacts({ ...only, sources: [] }).length);
  assert.ok(withFacts({ ...only, runs: 'local' }).length, 'a full block needs every field');
});

test('a licence read later than the other facts has its own day', () => {
  assert.equal(verifiedText(only), 'license verified 2026-12-22');
  const full = entries.find(({ alt }) => alt.facts?.licenseCheckedOn).alt.facts;
  assert.equal(verifiedText(full), `facts verified ${full.checkedOn} · license verified ${full.licenseCheckedOn}`);
  assert.equal(verifiedText({ ...full, licenseCheckedOn: undefined }), `facts verified ${full.checkedOn}`);
  assert.deepEqual(withFacts(full), []);
  assert.ok(withFacts({ ...full, licenseCheckedOn: full.checkedOn }).length, 'the same day says nothing new');
  assert.ok(withFacts({ ...full, licenseCheckedOn: 'today' }).length);
  assert.ok(withFacts({ ...only, licenseCheckedOn: '2026-12-23' }).length, 'a licence-only block has one day');
});

test('a licence that limits use is never typed open source', () => {
  for (const license of ['LicenseRef-NocoBase-License-Agreement', 'AGPL-3.0 with Commons Clause', 'FSL-1.1-ALv2', 'Elastic-2.0', 'PolyForm-Shield-1.0.0']) {
    assert.ok(withFacts({ ...only, license }).some((p) => p.includes('type must be free')), license);
  }
  for (const license of ['MIT; enterprise folder commercial', 'AGPL-3.0-only or commercial', 'OSL-3.0', 'GPL']) {
    assert.deepEqual(withFacts({ ...only, license }), [], license);
  }
});

test('an open licence is never typed free: a hosted plan has the licence of the service', () => {
  const free = (license) => problems((a) => ({ ...a, type: 'free', repo: null, stars: null, lastCommit: null, facts: { ...only, license } }));
  for (const license of ['MIT', 'GPL-3.0 apps; AGPL-3.0 server', 'EUPL-1.2', 'OSL-3.0']) assert.ok(free(license).some((p) => p.includes('is open')), license);
  for (const license of ['proprietary-free', 'public domain', 'LicenseRef-AGPL-3.0 for personal use only', 'BUSL-1.1 from v40; AGPL-3.0 up to v39']) assert.deepEqual(free(license), [], license);
});

test('stars may be missing only for code that is not on GitHub', () => {
  assert.ok(problems((a) => ({ ...a, stars: null })).length);
  assert.deepEqual(problems((a) => ({ ...a, stars: null, repo: 'https://0xacab.org/leap/bitmask-vpn' })), []);
});

test('a product page takes its facts from a full block before a licence-only one', () => {
  const full = new Set(entries.filter(({ alt }) => alt.facts && !isLicenseOnly(alt.facts)).map(({ alt }) => productSlug(alt.name, alt.url)));
  for (const p of alternativeProducts()) if (full.has(p.slug)) assert.ok(!isLicenseOnly(p.facts), p.slug);
});

test('a product has one licence text on every page', () => {
  const groups = Map.groupBy(entries.filter(({ alt }) => alt.facts?.license), ({ alt }) => productSlug(alt.name, alt.url));
  for (const [slug, list] of groups) {
    const said = new Set(list.map(({ alt }) => alt.facts.license));
    assert.equal(said.size, 1, `${slug}: ${[...said].join(' / ')}`);
  }
});

test('a product checked for its licence has one type and one repository too', () => {
  const checked = new Set(['affine', 'artbot', 'baserow', 'baserow-free', 'bitwarden-free', 'draw-things', 'proton-pass-free', 'recipesage', 'teable', 'teable-free', 'tooljet-free', 'workadventure-free']);
  const groups = Map.groupBy(entries, ({ alt }) => productSlug(alt.name, alt.url));
  for (const [slug, list] of groups) {
    if (!checked.has(slug) && !list.some(({ alt }) => isLicenseOnly(alt.facts))) continue;
    const said = new Set(list.map(({ alt }) => `${alt.type} | ${alt.repo} | ${alt.facts?.license}`));
    assert.equal(said.size, 1, `${slug}: ${[...said].join(' / ')}`);
  }
});
