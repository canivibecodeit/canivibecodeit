/* Deleting an account, through the real endpoint: the member's builds, their
   files in storage (by exact key) and their name on submissions and words go,
   nobody else's do, and storage trouble does not stop it.
   Throwaway SQLite, or Postgres when DATABASE_URL points at a throwaway one;
   fake storage behind globalThis.fetch. Run: npm test */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import sharp from 'sharp';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-accdel-'));
const PG = !!process.env.DATABASE_URL;
Object.assign(process.env, {
  DATA_DIR: dir,
  BETTER_AUTH_SECRET: 'made-up-secret-for-this-test-only-0123456789',
  BETTER_AUTH_URL: 'http://localhost:8095',
  R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'kid', R2_SECRET_ACCESS_KEY: 'made-up', R2_BUCKET: 'bucket',
  R2_PUBLIC_BASE: 'https://media.example.test',
  BUILDS_LIVE: '1',
});
for (const k of ['R2_JURISDICTION', 'RESEND_API_KEY', 'RESEND_AUDIENCE_ID', 'ORIGIN_VERIFY_SECRET']) delete process.env[k];

const store = new Set();
const requests = [];
const logged = [];
let storage = 'up'; // or 'down', or a key that fails
let duringPut = null; // what happens while an upload is on its way
const realFetch = globalThis.fetch;
const realError = console.error;
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  assert.equal(u.host, 'acc.r2.cloudflarestorage.com');
  const key = u.pathname.replace('/bucket/', '');
  requests.push(`${init.method} ${key}${u.search}`);
  if (storage === 'down') throw new Error('storage unreachable');
  if (storage === key) return new Response('no', { status: 500 });
  if (init.method === 'PUT') {
    await duringPut?.(key);
    store.add(key);
    return new Response(null, { status: 200 });
  }
  return new Response(null, { status: store.delete(key) ? 204 : 404 });
};

let db, auth, account, media;
before(async () => {
  db = await import('../src/lib/db.js');
  auth = await (await import('../src/lib/auth.js')).getAuth();
  account = await import('../src/pages/api/account/delete.js');
  media = await import('../src/lib/account-files.js');
});
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  storage = 'up';
  duringPut = null;
  requests.length = 0;
  logged.length = 0;
  console.error = (...a) => logged.push(a.join(' '));
});

async function signIn(user) {
  const ctx = await auth.$context;
  const session = await ctx.internalAdapter.createSession(user.id);
  const sig = crypto.createHmac('sha256', ctx.secret).update(session.token).digest('base64');
  return `${ctx.authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${sig}`)}`;
}

async function member(name) {
  const ctx = await auth.$context;
  const user = await ctx.internalAdapter.createUser({ name, email: `${name}-${crypto.randomUUID()}@example.test`, emailVerified: true });
  const cookie = await signIn(user);

  const { newId } = await import('../src/lib/builds.js');
  const files = [];
  const builds = [];
  for (const status of ['live', 'pending']) {
    const b = {
      id: newId('b'), user_id: user.id, app_slug: null, name: `${name} ${status}`, slug: `${name}-${status}`, one_liner: 'x', goes: 'one',
      prompt: 'p', story: null, where_broke: 'nowhere', tool: 'claude', media: '[]', by_owner: 0, status, created_at: Date.now(),
    };
    await db.insertBuild(b);
    builds.push(b.id);
    files.push(`builds/og/${b.id}.png`);
  }
  for (const build of [builds[0], null]) {
    const id = newId('bm');
    const key = `builds/2026-12/${id}.webp`;
    await db.insertBuildMedia({ id, user_id: user.id, key, created_at: Date.now() });
    if (build) await db.claimBuildMedia([id], build, user.id);
    files.push(key);
  }
  files.forEach((f) => store.add(f));
  const sub = crypto.randomUUID();
  await db.insertSubmission({
    id: sub, slug: `s-${sub}`, app_name: 'App', app_url: 'https://app.test', take: 'good', submitter: name, user_id: user.id, status: 'done', created_at: Date.now(),
  });
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const word = `z${[...crypto.randomBytes(10)].map((n) => letters[n % 26]).join('')}`;
  const raw = await db.authDatabase();
  const values = ['Z', word, user.id, 'live', Date.now()];
  if (PG) await raw.query('INSERT INTO abc_words (letter, word, user_id, status, created_at) VALUES ($1, $2, $3, $4, $5)', values);
  else raw.prepare('INSERT INTO abc_words (letter, word, user_id, status, created_at) VALUES (?, ?, ?, ?, ?)').run(...values);
  return { user, cookie, files, builds, sub, word };
}

const rows = async (sql, value) => {
  const raw = await db.authDatabase();
  return PG ? (await raw.query(sql.replace('?', '$1'), [value])).rows : raw.prepare(sql).all(value);
};
const remove = (m) => account.POST({
  request: new Request('http://localhost:8095/api/account/delete', {
    method: 'POST', headers: { cookie: m.cookie, origin: 'http://localhost:8095', 'content-type': 'application/json' }, body: '{}',
  }),
  locals: { user: m.user },
});
const traces = async (m) => ({
  users: (await rows('SELECT id FROM "user" WHERE id = ?', m.user.id)).length,
  builds: (await rows('SELECT id FROM builds WHERE user_id = ?', m.user.id)).length,
  media: (await rows('SELECT id FROM build_media WHERE user_id = ?', m.user.id)).length,
  submission: (await rows('SELECT user_id, submitter, take, app_name FROM submissions WHERE id = ?', m.sub))[0],
  word: (await rows('SELECT user_id, status FROM abc_words WHERE word = ?', m.word))[0],
});
const GONE = (m) => ({
  users: 0, builds: 0, media: 0,
  submission: { user_id: null, submitter: null, take: 'good', app_name: 'App' },
  word: { user_id: null, status: 'live' },
});

test('a deleted account takes its own files and names along, and nobody else’s', async () => {
  const leaver = await member('ann');
  const stays = await member('bea');
  const was = await traces(stays);
  const res = await remove(leaver);
  assert.equal(res.status, 200, JSON.stringify(logged));
  assert.deepEqual(await traces(leaver), GONE(leaver));
  assert.deepEqual(requests.toSorted(), leaver.files.map((f) => `DELETE ${f}`).toSorted(), 'each of the exact keys, nothing else');
  assert.ok(stays.files.every((f) => store.has(f)));
  assert.deepEqual(await traces(stays), was);
  assert.equal(was.submission.submitter, 'bea');
  assert.deepEqual(logged, []);
});

test('storage down or refusing one file: the account still goes, and the log names what is left', async () => {
  for (const kind of ['down', 'one']) {
    logged.length = 0;
    const m = await member('cat');
    storage = kind === 'down' ? 'down' : m.files[2];
    const res = await remove(m);
    assert.equal(res.status, 200);
    assert.deepEqual(await traces(m), GONE(m));
    const line = logged.find((l) => /left in storage/.test(l));
    const left = kind === 'down' ? m.files : [m.files[2]];
    for (const f of m.files) assert.equal(line.includes(f), left.includes(f), f);
    assert.ok(!logged.join().includes(m.user.id) && !logged.join().includes('@example.test'));
  }
});

test('an account that cannot be deleted keeps its files', async () => {
  const m = await member('dee');
  const raw = await db.authDatabase();
  if (PG) {
    await raw.query(`CREATE OR REPLACE FUNCTION cvci_test_keep() RETURNS trigger AS $$
      BEGIN IF OLD.id = '${m.user.id}' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN OLD; END $$ LANGUAGE plpgsql`);
    await raw.query('CREATE TRIGGER cvci_test_keep BEFORE DELETE ON "user" FOR EACH ROW EXECUTE FUNCTION cvci_test_keep()');
  } else raw.exec(`CREATE TRIGGER cvci_test_keep BEFORE DELETE ON "user" WHEN OLD.id = '${m.user.id}' BEGIN SELECT RAISE(ABORT, 'injected failure'); END`);
  try {
    assert.equal((await remove(m)).status, 400);
  } finally {
    if (PG) await raw.query('DROP TRIGGER cvci_test_keep ON "user"');
    else raw.exec('DROP TRIGGER cvci_test_keep');
  }
  assert.deepEqual(requests, []);
  assert.deepEqual((await media.accountFileKeys(m.user.id)).toSorted(), m.files.toSorted(), 'and a second try still knows them');
  m.cookie = await signIn(m.user);
  assert.equal((await remove(m)).status, 200);
  assert.ok(m.files.every((f) => !store.has(f)));
});

test('storage deletes take one whole key, never a prefix, a folder or nothing', async () => {
  const { r2Delete } = await import('../src/lib/r2.js');
  for (const bad of ['', undefined, null, '/', 'builds/', 'builds', '*', 'builds/*', '../x/y.png', 'a/../b.png', 'a//b.png', 'a/b.png?x']) {
    await assert.rejects(() => r2Delete(bad), /not an object key/, String(bad));
  }
  assert.deepEqual(requests, []);
});

test('the library failing right after the account is gone: the files still go', async () => {
  const m = await member('eve');
  const { internalAdapter } = await auth.$context;
  const real = internalAdapter.deleteUserSessions;
  internalAdapter.deleteUserSessions = async () => { throw new Error('injected failure'); };
  try {
    await remove(m);
  } finally {
    internalAdapter.deleteUserSessions = real;
  }
  assert.deepEqual(await traces(m), GONE(m));
  assert.ok(m.files.every((f) => !store.has(f)));
});

async function upload(m) {
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#0a64c8' } }).png().toBuffer();
  const body = new FormData();
  body.set('file', new File([png], 'a.png', { type: 'image/png' }));
  return (await import('../src/pages/api/build/media.js')).POST({
    request: new Request('http://localhost:8095/api/build/media', { method: 'POST', headers: { origin: 'http://localhost:8095' }, body }),
    locals: { user: m.user },
  });
}

test('an upload that crosses the deletion leaves no image and no record', async () => {
  // The account goes while the image is on its way to storage.
  const stored = store.size;
  const early = await member('fay');
  duringPut = async () => assert.equal((await remove(early)).status, 200);
  const res = await upload(early);
  assert.equal(res.status, 401);
  assert.deepEqual(await traces(early), GONE(early));
  assert.ok(requests.some((r) => r.startsWith('PUT ')));
  assert.equal(store.size, stored, 'nothing new in storage');

  // The upload finishes after the keys were read, before the account goes.
  duringPut = null;
  const late = await member('gil');
  const { internalAdapter } = await auth.$context;
  const real = internalAdapter.deleteUser;
  internalAdapter.deleteUser = async (id) => {
    assert.equal((await upload(late)).status, 200);
    return real(id);
  };
  try {
    assert.equal((await remove(late)).status, 200);
  } finally {
    internalAdapter.deleteUser = real;
  }
  assert.deepEqual(await traces(late), GONE(late));
  assert.equal(store.size, stored);

  // Without a deletion an upload is kept.
  const stays = await member('hal');
  const ok = await upload(stays);
  assert.equal(ok.status, 200);
  assert.ok(store.has((await ok.json()).url.replace('https://media.example.test/', '')));
});

test('a share card drawn while its build is deleted is removed again', async () => {
  const { generateBuildOg } = await import('../src/lib/build-og.js');
  const m = await member('ivy');
  assert.equal(await db.setUserHandle(m.user.id, `ivy${crypto.randomBytes(4).toString('hex')}`), true);
  const card = `builds/og/${m.builds[0]}.png`;
  duringPut = async () => assert.equal((await remove(m)).status, 200);
  await generateBuildOg(m.builds[0]);
  assert.ok(requests.includes(`PUT ${card}`));
  assert.equal(requests.at(-1), `DELETE ${card}`);
  assert.ok(!store.has(card));
  // A build that is still there keeps its card.
  duringPut = null;
  const k = await member('kim');
  await db.setUserHandle(k.user.id, `kim${crypto.randomBytes(4).toString('hex')}`);
  await generateBuildOg(k.builds[0]);
  assert.ok(store.has(`builds/og/${k.builds[0]}.png`));
  assert.equal((await db.buildById(k.builds[0])).og_image, `https://media.example.test/builds/og/${k.builds[0]}.png`);
});
