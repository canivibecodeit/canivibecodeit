/* scripts/indexnow.mjs: a list of changed pages, sent by hand only.
   No request leaves these tests. Run: npm test */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ENDPOINT, findKey, MAX_URLS, payload, readUrls, SITE, submit } from '../scripts/indexnow.mjs';

test('one key file, holding its own name', () => {
  assert.match(findKey(), /^[a-f0-9]{32}$/);
});

test('the list: paths and full addresses, each page once', () => {
  assert.deepEqual(readUrls('# changed\n/moz-pro\n\nhttps://canivibecodeit.com/moz-pro\n /canva/alternatives \n'), [
    `${SITE}/moz-pro`,
    `${SITE}/canva/alternatives`,
  ]);
});

test('the list: other sites, queries, API paths, nothing and too much are refused', () => {
  for (const line of ['https://example.com/a', '//example.com/a', 'moz-pro', '/moz-pro?x=1', '/api/votes', 'https://canivibecodeit.com.example.com/']) {
    assert.throws(() => readUrls(line), /not a page of/, line);
  }
  assert.throws(() => readUrls('\n# nothing\n'), /empty/);
  assert.throws(() => readUrls(Array.from({ length: MAX_URLS + 1 }, (_, i) => `/a${i}`).join('\n')), /at most 500/);
});

const reply = (status, body = '') => ({ status, ok: status === 200, text: async () => body });

test('sends one request with the key and the pages', async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push([url, init]);
    return url.endsWith('.txt') ? reply(200, 'k\n') : url === ENDPOINT ? reply(202) : reply(200);
  };
  assert.equal(await submit([`${SITE}/a`, `${SITE}/b`], 'k', fetchFn), 202);
  const sent = calls.filter(([url]) => url === ENDPOINT);
  assert.equal(sent.length, 1);
  assert.deepEqual(JSON.parse(sent[0][1].body), payload('k', [`${SITE}/a`, `${SITE}/b`]));
});

test('sends nothing when the key file is not live or a page does not answer 200', async () => {
  const guard = (answer) => async (url) => {
    assert.notEqual(url, ENDPOINT);
    return answer(url);
  };
  await assert.rejects(submit([`${SITE}/a`], 'k', guard(() => reply(404))), /not live/);
  await assert.rejects(submit([`${SITE}/a`], 'k', guard((u) => (u.endsWith('.txt') ? reply(200, 'k') : reply(301)))), /301 https/);
});

test('nothing in the app calls it', () => {
  const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : [path.join(dir, f)]));
  for (const f of walk('src').filter((x) => /\.(astro|js|mjs)$/.test(x))) assert.doesNotMatch(readFileSync(f, 'utf8'), /indexnow/i, f);
  assert.doesNotMatch(readFileSync('package.json', 'utf8'), /indexnow/i);
});
