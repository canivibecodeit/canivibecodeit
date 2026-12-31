/* The admin pages' sign-in (lib/admin-cookie.js) and the two endpoints their
   forms post to: the token stays out of the address and the page, the cookie
   opens both, mailed links and scripts keep working.
   Throwaway SQLite, or Postgres when DATABASE_URL points at a throwaway one.
   Run: npm test */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-admin-'));
const SITE = 'https://example.test';
const TOKEN = 'admin-test-token';
process.env.DATA_DIR = dir;
process.env.ADMIN_TOKEN = TOKEN;
process.env.SITE_URL = SITE;
process.env.BETTER_AUTH_URL = SITE;
process.env.BETTER_AUTH_SECRET ??= 'local-test-only';
delete process.env.SPONSOR_SIGNING_SECRET;
delete process.env.RESEND_API_KEY;

let db, sponsors, gate, sponsorAdmin, buildAdmin, newId, maker;
before(async () => {
  db = await import('../src/lib/db.js');
  sponsors = await import('../src/lib/sponsors.js');
  gate = await import('../src/lib/admin-cookie.js');
  sponsorAdmin = await import('../src/pages/api/sponsor/admin.js');
  buildAdmin = await import('../src/pages/api/build/admin.js');
  ({ newId } = await import('../src/lib/builds.js'));
  const { internalAdapter } = await (await (await import('../src/lib/auth.js')).getAuth()).$context;
  maker = await internalAdapter.createUser({ name: 'maker', email: `${crypto.randomUUID()}@example.test`, emailVerified: true });
});
after(() => rmSync(dir, { recursive: true, force: true }));

// Astro.cookies, as far as the code uses it.
const jar = (value) => {
  const set = [];
  return { set: (...args) => set.push(args), get: (name) => (name === 'bg_admin' && value ? { value } : undefined), written: set };
};
const open = (query, cookies) =>
  gate.adminGate({
    url: new URL(`${SITE}/admin/sponsors${query}`),
    cookies,
    redirect: (to) => new Response(null, { status: 302, headers: { Location: to } }),
  }, '/admin/sponsors');

test('a right ?token= is kept in an HttpOnly cookie and answered with the bare path', () => {
  const cookies = jar();
  const res = open(`?token=${TOKEN}`, cookies);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/admin/sponsors');
  assert.deepEqual(cookies.written, [
    ['bg_admin', TOKEN, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 28800 }],
  ]);
});

test('without a right token the cookie decides', () => {
  assert.equal(open('', jar(TOKEN)), null);
  assert.equal(open('?msg=done', jar(TOKEN)), null);
  for (const [query, cookie] of [['', undefined], ['?token=', undefined], ['?token=wrong', undefined], ['?token=wrong', 'old-token']]) {
    const cookies = jar(cookie);
    assert.equal(open(query, cookies).status, 404, `${query} ${cookie}`);
    assert.deepEqual(cookies.written, []);
  }
});

test('after a changed ADMIN_TOKEN the old cookie gets a 404 and the new token still signs in', () => {
  process.env.ADMIN_TOKEN = 'the-new-token';
  try {
    assert.equal(open('', jar(TOKEN)).status, 404);
    const cookies = jar(TOKEN);
    assert.equal(open('?token=the-new-token', cookies).status, 302);
    assert.equal(cookies.written[0][1], 'the-new-token');
  } finally {
    process.env.ADMIN_TOKEN = TOKEN;
  }
});

test('the pages ask the gate first and carry no token', () => {
  for (const name of ['sponsors', 'builds']) {
    const page = readFileSync(`src/pages/admin/${name}.astro`, 'utf8');
    assert.match(page, new RegExp(`const denied = adminGate\\(Astro, '/admin/${name}'\\);\\nif \\(denied\\) return denied;`));
    assert.doesNotMatch(page, /token/i);
    assert.match(page, new RegExp(`const returnTo = '/admin/${name}';`));
  }
});

/* ---------- the endpoints ---------- */

const post = (mod, fields, { cookie, origin, asJson } = {}) =>
  mod.POST({
    cookies: jar(cookie),
    request: new Request(`${SITE}/api/x/admin`, {
      method: 'POST',
      headers: {
        'content-type': asJson ? 'application/json' : 'application/x-www-form-urlencoded',
        ...(origin ? { origin } : {}),
      },
      body: asJson ? JSON.stringify(fields) : new URLSearchParams(fields).toString(),
    }),
  });

let seq = 0;
async function heldPurchase(status = 'hold') {
  const id = crypto.randomUUID();
  await db.insertPurchase({ id, slot_id: 'L1', status, amount_cents: 100, details_token: sponsors.newToken(), created_at: Date.now(), hold_expires_at: Date.now() + 60_000 });
  return id;
}
async function pendingBuild() {
  const id = newId('b');
  seq += 1;
  await db.insertBuild({
    id, user_id: maker.id, app_slug: null, name: `Build ${seq}`, slug: `admin-build-${seq}`, one_liner: 'x', goes: 'one-shot',
    prompt: null, story: null, where_broke: 'x', tool: 'x', model: null, model_norm: null, demo_url: null, repo_url: null,
    chat_url: null, media: '[]', affiliation: null, by_owner: 0, status: 'pending', created_at: Date.now(),
  });
  return id;
}
const ENDPOINTS = {
  sponsor: { mod: () => sponsorAdmin, make: heldPurchase, action: 'clear_hold', page: '/admin/sponsors', untouched: 'hold', changed: 'expired_hold', row: (id) => db.purchaseById(id) },
  build: { mod: () => buildAdmin, make: pendingBuild, action: 'reject', page: '/admin/builds', untouched: 'pending', changed: 'rejected', row: (id) => db.buildById(id) },
};

for (const [name, e] of Object.entries(ENDPOINTS)) {
  const run = async (fields, opts) => {
    const id = await e.make();
    const res = await post(e.mod(), { id, action: e.action, return_to: e.page, ...fields }, opts);
    return { res, status: (await e.row(id)).status };
  };

  test(`${name} admin: a form post with the cookie works and goes back to the bare page`, async () => {
    const { res, status } = await run({}, { cookie: TOKEN, origin: SITE });
    assert.equal(res.status, 303);
    assert.match(res.headers.get('location'), new RegExp(`^${e.page}\\?msg=`));
    assert.doesNotMatch(res.headers.get('location'), /token/);
    assert.equal(status, e.changed);
  });

  test(`${name} admin: a script's token in the body works, without an Origin and beside an old cookie`, async () => {
    for (const cookie of [undefined, 'old-token']) {
      const { res, status } = await run({ token: TOKEN }, { cookie, asJson: true });
      assert.equal(res.status, 200);
      assert.equal(status, e.changed);
    }
  });

  test(`${name} admin: nothing happens without a right cookie or token`, async () => {
    for (const [fields, cookie] of [[{}, undefined], [{}, 'old-token'], [{ token: 'wrong' }, undefined], [{ token: '' }, '']]) {
      const { res, status } = await run(fields, { cookie, origin: SITE });
      assert.equal(res.status, 404);
      assert.equal(status, e.untouched);
    }
  });

  test(`${name} admin: a post from another origin is refused`, async () => {
    for (const origin of ['https://other.test', 'https://sub.example.test', 'http://example.test', 'null']) {
      const { res, status } = await run({}, { cookie: TOKEN, origin });
      assert.equal(res.status, 403, origin);
      assert.equal(status, e.untouched);
    }
  });
}

test('a mailed link decides its own purchase and action, and nothing else', async () => {
  const id = await heldPurchase('submitted');
  const other = await heldPurchase('submitted');
  const sig = sponsors.signAction(id, 'approve');
  const back = `/admin/decide?id=${id}&action=approve&sig=${sig}`;
  const send = (fields) => post(sponsorAdmin, { id, action: 'approve', sig, return_to: back, ...fields }, { origin: SITE });
  assert.equal((await send({ id: other })).status, 404);
  assert.equal((await send({ action: 'expire' })).status, 404);
  const res = await send({});
  assert.equal(res.status, 303);
  assert.ok(res.headers.get('location').startsWith(`${back}&msg=`));
  assert.equal((await db.purchaseById(id)).status, 'live');
  assert.equal((await db.purchaseById(other)).status, 'submitted');
  await db.updatePurchase(id, { status: 'expired', ends_at: Date.now() });
});
