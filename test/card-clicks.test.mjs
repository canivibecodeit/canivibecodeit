/* Which card clicks the page reports to /api/spot: a running card's, never our
   own house card's, on the rails and on the tape. The click handler is run as
   it stands in app.js, against stub cards. Run: npm test */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const app = readFileSync('public/js/app.js', 'utf8');
const from = app.indexOf("$$('.sp-card, .sp-banner, .sp-tape-item')");
const handler = app.slice(from, app.indexOf('// The form submits natively', from));

function click(className, state) {
  const sent = [];
  const tracked = [];
  let onClick;
  const el = {
    dataset: { slot: 'L3', ...(state ? { state } : {}) },
    classList: { contains: (c) => className.split(' ').includes(c) },
    addEventListener: (_type, fn) => { onClick = fn; },
  };
  vm.runInNewContext(handler, {
    $$: () => [el],
    track: (name) => tracked.push(name),
    navigator: { sendBeacon: (url, body) => sent.push([url, JSON.parse(body)]) },
  });
  onClick();
  assert.deepEqual(tracked, ['sponsor_slot_click'], 'analytics still hears of every click');
  return sent;
}

test('a click on a running card is reported, one on the house card is not', () => {
  assert.deepEqual(click('sp-card live', 'live'), [['/api/spot', { slot: 'L3', surface: 'rail' }]]);
  assert.deepEqual(click('sp-tape-item live'), [['/api/spot', { slot: 'L3', surface: 'tape' }]]);
  assert.deepEqual(click('sp-card live', 'house'), []);
  assert.deepEqual(click('sp-tape-item live', 'house'), []);
  assert.deepEqual(click('sp-tape-item open'), []);
});

test('the rails and the tape both mark the house card', () => {
  for (const file of ['SponsorCard', 'SponsorTape']) {
    const src = readFileSync(`src/components/${file}.astro`, 'utf8');
    const links = src.match(/<a\s[^>]*?withUtm\((?:s\.)?house\.url[^>]*>/g) ?? [];
    assert.equal(links.length, 1, file);
    assert.match(links[0], /data-state="house"/, file);
  }
});
