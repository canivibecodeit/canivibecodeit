/* One repository shows one pair of stars and commit month on every page: the
   pair of the entry checked last, not the highest number. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { allApps, alternativeProducts, shareRepoNumbers } from '../src/lib/apps.js';

const alt = (stars, lastCommit, checkedOn, repo = 'https://github.com/a/b') => ({ repo, stars, lastCommit, checkedOn });
const shown = (...alts) => shareRepoNumbers(alts.map((a, i) => ({ slug: `app-${i}`, alternatives: [a] })))
  .map((app) => `${app.alternatives[0].stars} ${app.alternatives[0].lastCommit}`);

test('the entry checked last decides, also when its number is lower', () => {
  assert.deepEqual(shown(alt(900, '2026-07', '2026-08-01'), alt(850, '2026-11', '2026-12-01')), ['850 2026-11', '850 2026-11']);
});

test('on the same day the later commit month decides, then the file name', () => {
  assert.deepEqual(shown(alt(900, '2026-07', '2026-12-01'), alt(850, '2026-11', '2026-12-01')), ['850 2026-11', '850 2026-11']);
  assert.deepEqual(shown(alt(850, '2026-11', '2026-12-01'), alt(900, '2026-11', '2026-12-01')), ['850 2026-11', '850 2026-11']);
});

test('both numbers come from one entry, dates stay, other repositories are left alone', () => {
  const apps = [
    { slug: 'a', alternatives: [alt(5, '2026-09', '2026-08-01', 'https://github.com/A/B/'), alt(1, '2026-01', '2026-12-01', 'https://github.com/a/c')] },
    { slug: 'b', alternatives: [alt(7, '2026-08', '2026-12-01'), { repo: null, stars: null, lastCommit: null, checkedOn: '2026-12-02' }] },
    { slug: 'c' },
  ];
  shareRepoNumbers(apps);
  assert.deepEqual(apps[0].alternatives[0], alt(7, '2026-08', '2026-08-01', 'https://github.com/A/B/'));
  assert.deepEqual(apps[0].alternatives[1], alt(1, '2026-01', '2026-12-01', 'https://github.com/a/c'));
  assert.equal(apps[1].alternatives[1].stars, null);
});

test('directory: no repository shows two different pairs, and every pair is stored in a file', () => {
  const stored = new Set();
  for (const f of readdirSync('data/apps')) for (const a of JSON.parse(readFileSync(`data/apps/${f}`, 'utf8')).alternatives ?? []) {
    if (a.repo) stored.add(`${a.repo.toLowerCase()} ${a.stars} ${a.lastCommit}`);
  }
  const seen = new Map();
  for (const app of allApps()) for (const a of app.alternatives ?? []) {
    if (!a.repo) continue;
    const key = a.repo.toLowerCase(), pair = `${a.stars} ${a.lastCommit}`;
    assert.ok(stored.has(`${key} ${pair}`), `${app.slug}: ${key} ${pair}`);
    assert.equal(seen.get(key) ?? pair, pair, `${app.slug}: ${key}`);
    seen.set(key, pair);
  }
  for (const p of alternativeProducts()) if (p.repo) assert.equal(`${p.stars} ${p.lastCommit}`, seen.get(p.repo.toLowerCase()), p.slug);
});
