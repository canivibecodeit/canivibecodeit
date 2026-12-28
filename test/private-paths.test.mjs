/* Private pages stay out of analytics (lib/private-paths.js). /analytics.js is
   run as it is served, against a stand-in posthog. Run: npm test */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { PRIVATE_PATHS, isPrivateUrl } from '../src/lib/private-paths.js';
import { GET } from '../src/pages/analytics.js.js';

const SITE = 'https://canivibecodeit.com';
const PRIVATE = [
  ...PRIVATE_PATHS.map((p) => p.replace(/\/$/, '') + '/x'),
  '/admin/sponsors', '/account', '/sponsor/stats?token=abc', '/thebuildgames/entry?t=1',
  '/studies/p/a-token/a-study', '/studies/p/a-token/a-study/files/log.md', '/thebuildgames/judging/somebody',
  '/Studies/P/a-token/a-study', '/nope?token=abc', '/nope?a=1&token=abc',
];
const PUBLIC = ['/', '/notion', '/sponsor', '/studies', '/studies/can-you-vibecode-ahrefs', '/thebuildgames', '/thebuildgames/results', '/?q=token', '/alternative/admin-kit'];

async function beforeSend() {
  const had = process.env.POSTHOG_KEY;
  process.env.POSTHOG_KEY = 'phc_test';
  const code = await (await GET()).text();
  if (had === undefined) delete process.env.POSTHOG_KEY;
  else process.env.POSTHOG_KEY = had;
  let config;
  const script = {};
  const sandbox = {
    location: { origin: SITE },
    document: { createElement: () => script, head: { appendChild() {} } },
    posthog: { init: (_key, c) => { config = c; } },
  };
  vm.runInNewContext(code, sandbox);
  script.onload();
  return config.before_send;
}

test('no event leaves the browser from a private page, every other page is unaffected', async () => {
  const send = await beforeSend();
  for (const p of PRIVATE) {
    const ev = { properties: { $current_url: SITE + p } };
    assert.equal(send(ev), null, p);
    assert.equal(isPrivateUrl(new URL(p, SITE)), true, p);
  }
  for (const p of PUBLIC) {
    const ev = { properties: { $current_url: SITE + p } };
    assert.equal(send(ev), ev, p);
    assert.equal(isPrivateUrl(new URL(p, SITE)), false, p);
  }
});
