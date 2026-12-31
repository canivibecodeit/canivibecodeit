/* The submit form's pipeline when GitHub does not take the pull request or
   the AI gives no draft: the submission is kept, no draft is paid for, one mail goes out a day, and
   /api/submit/admin runs kept rows again. Real endpoints; GitHub, the draft,
   the favicon and the mail are stand-ins behind globalThis.fetch. Throwaway
   SQLite, or Postgres when DATABASE_URL points at a throwaway one.
   Run: npm test */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-submit-'));
const TOKEN = 'made-up-bot-token';
Object.assign(process.env, {
  DATA_DIR: dir,
  BETTER_AUTH_SECRET: 'made-up-secret-for-this-test-only-0123456789',
  GITHUB_BOT_USER: 'made-up-bot',
  GITHUB_BOT_TOKEN: TOKEN,
  OPENROUTER_API_KEY: 'made-up',
  RESEND_API_KEY: 'made-up',
  DIGEST_ALERT_EMAIL: 'owner@example.test',
  ADMIN_TOKEN: 'made-up-admin-token',
  BUILDS_LIVE: '1',
  R2_PUBLIC_BASE: 'https://media.example.test',
});
for (const k of ['BUILDS_AI_REVIEW', 'ORIGIN_VERIFY_SECRET', 'BETTER_AUTH_URL', 'SITE_URL']) delete process.env[k];

const REFUSED = { message: 'Forbidden for <this> bot', documentation_url: 'https://docs.example.test' };
const DRAFT = JSON.parse(readFileSync(new URL('../data/apps/calendly.json', import.meta.url), 'utf8'));

let github; // (method, path, headers) => [status, body], or throws
let draft; // the model's reply as a string
let ai; // when set: the whole answer of the draft request, as github's
let calls; // every request: 'github GET /…', 'draft', 'icon', 'mail'
let mails;
let mailOk;
let openPrs; // slug -> url, as GitHub would list them
const reply = (status, body) =>
  new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body), { status });

function works(method, p, _headers, body) {
  if (p.startsWith('/repos/canivibecodeit/canivibecodeit/pulls?')) {
    const slug = p.split(':submit-')[1];
    return [200, openPrs.has(slug) ? [{ html_url: openPrs.get(slug) }] : []];
  }
  if (p === '/repos/canivibecodeit/canivibecodeit/pulls') {
    const url = `https://github.com/canivibecodeit/canivibecodeit/pull/${openPrs.size + 1}`;
    openPrs.set(body.head.split(':submit-')[1], url);
    return [201, { html_url: url }];
  }
  if (p.endsWith('/git/ref/heads/main')) return [200, { object: { sha: 'abc' } }];
  if (p.endsWith('/git/refs')) return [201, {}];
  return [200, {}];
}
const refuses = () => [403, REFUSED];

const realFetch = globalThis.fetch;
const realError = console.error;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const body = init.body ? JSON.parse(init.body) : null;
  if (u.host === 'api.github.com') {
    const p = `${u.pathname}${u.search}`;
    calls.push(`github ${init.method ?? 'GET'} ${p}`);
    return reply(...github(init.method ?? 'GET', p, new Headers(init.headers), body));
  }
  if (u.host === 'openrouter.ai') {
    calls.push('draft');
    if (ai) return reply(...ai());
    const slug = body.messages[0].content.match(/must be exactly "([^"]+)"/)[1];
    return reply(200, { choices: [{ message: { content: draft ?? JSON.stringify({ ...DRAFT, slug }) } }] });
  }
  if (u.host === 'www.google.com') {
    calls.push('icon');
    return reply(404, {});
  }
  assert.equal(u.host, 'api.resend.com');
  calls.push('mail');
  mails.push(body);
  return mailOk ? reply(200, { id: 'x' }) : reply(500, {});
};

let db, submissions, submit, admin, logged;
before(async () => {
  db = await import('../src/lib/db.js');
  submissions = await import('../src/lib/submissions.js');
  submit = await import('../src/pages/api/submit.js');
  admin = await import('../src/pages/api/submit/admin.js');
});
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  github = works;
  draft = null;
  ai = null;
  calls = [];
  mails = [];
  mailOk = true;
  openPrs = new Map();
  logged = [];
  console.error = (...a) => logged.push(a.join(' '));
  await db.consumeRateLimit('submit:github-alert', 48 * 3600e3);
  await db.consumeRateLimit('submit:ai-alert', 48 * 3600e3);
  // Nothing a test before this one kept may be picked up here.
  for (const r of await db.rerunnableSubmissions()) await db.updateSubmission(r.id, { status: 'rejected' });
});

let n = 0;
const fresh = () => `Zorblax ${(n += 1)}`;
const until = async (check) => {
  for (let i = 0; i < 400; i += 1) {
    const got = await check();
    if (got) return got;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail('waited too long');
};

async function send(name) {
  n += 1;
  const res = await submit.POST({
    request: new Request('http://localhost/api/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${n}` },
      body: JSON.stringify({ name, url: `https://${submissions.slugify(name)}.example.test`, take: 'yes', submitter: 'Ann' }),
    }),
    locals: {},
  });
  return { status: res.status, body: await res.json() };
}
async function poll(id) {
  const url = new URL(`http://localhost/api/submit?id=${id}`);
  return (await submit.GET({ request: new Request(url), url, clientAddress: '10.1.1.1' })).json();
}
const settled = (id) =>
  until(async () => {
    const p = await poll(id);
    return ['queued', 'drafting', 'opening'].includes(p.status) ? null : p;
  });

async function row(fields = {}) {
  const name = fields.app_name ?? fresh();
  const s = {
    id: randomUUID(), slug: submissions.slugify(name), app_name: name,
    app_url: `https://${submissions.slugify(name)}.example.test/`, take: null, submitter: null,
    user_id: null, status: 'queued', created_at: Date.now(), ...fields,
  };
  await db.insertSubmission({ ...s, status: 'queued' });
  if (s.status !== 'queued' || s.error) await db.updateSubmission(s.id, { status: s.status, error: s.error ?? null });
  return s.id;
}
const statusOf = async (id) => (await db.submissionById(id)).status;

test('a refusal keeps the submission, pays for no draft and tells the visitor so', async () => {
  github = refuses;
  const sent = await send(fresh());
  assert.equal(sent.status, 202);
  assert.deepEqual(await settled(sent.body.id), { status: 'saved', prUrl: null, message: null });
  assert.ok(!calls.includes('draft'), calls.join('\n'));
  await until(() => mails.length === 1);
  const kept = await db.submissionById(sent.body.id);
  assert.equal(kept.error, 'github: 403 Forbidden for <this> bot');
  assert.equal(kept.take, 'yes');
  assert.equal(kept.submitter, 'Ann');

  const js = readFileSync(new URL('../public/js/submit.js', import.meta.url), 'utf8');
  const line = js.match(/s === 'saved'\)[^]*?line: '([^']+)'/)[1];
  assert.match(line, /saved and will be looked at/);
  assert.doesNotMatch(line, /try again|error|later|soon/);
});

test('one mail a day with the reason, and never the token', async () => {
  github = refuses;
  for (let i = 0; i < 3; i += 1) {
    assert.equal(await submissions.processSubmission(await row(), { name: 'x', url: 'https://x.example.test', slug: `x-${i}` }), 'saved');
  }
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'owner@example.test');
  assert.match(mails[0].html, /403 Forbidden for &lt;this&gt; bot/);
  assert.ok(!JSON.stringify([mails, logged]).includes(TOKEN));
});

test('a mail that fails does not use up the day', async () => {
  github = refuses;
  const run = async () => submissions.processSubmission(await row(), { name: 'x', url: 'https://x.example.test', slug: 'x' });
  mailOk = false;
  await run();
  await run();
  mailOk = true;
  await run();
  await run();
  assert.equal(mails.length, 3); // two that failed, one that went out
});

test("a 422 is stored with GitHub's first detail, shortened", async () => {
  const store = async (body) => {
    github = () => [422, body];
    const id = await row();
    await submissions.processSubmission(id, { name: 'x', url: 'https://x.example.test', slug: 'x' });
    return (await db.submissionById(id)).error;
  };
  const message = 'Validation Failed';
  assert.equal(
    await store({ message, errors: [{ code: 'custom', message: 'No commits between main and x' }, { message: 'second' }] }),
    'github: 422 Validation Failed: No commits between main and x'
  );
  assert.equal(await store({ message, errors: [{ message: 'y'.repeat(900) }] }), `github: 422 Validation Failed: ${'y'.repeat(200)}`);
  for (const errors of [undefined, [], [{ code: 'invalid' }], [null], 'odd']) {
    assert.equal(await store({ message, errors }), 'github: 422 Validation Failed');
  }
});

test('no answer from GitHub counts the same, and its error text goes nowhere', async () => {
  github = () => {
    throw new TypeError(`Headers.append: "Bearer ${TOKEN}" is an invalid header value.`);
  };
  const id = await row();
  assert.equal(await submissions.processSubmission(id, { name: 'x', url: 'https://x.example.test', slug: 'x' }), 'saved');
  assert.equal((await db.submissionById(id)).error, 'github: no answer (TypeError)');
  assert.ok(!JSON.stringify([mails, logged]).includes(TOKEN));

  // An answer that is no JSON (a gateway's error page) is no answer either.
  github = () => [502, '<html>bad gateway</html>'];
  assert.equal(await submissions.processSubmission(id, { name: 'x', url: 'https://x.example.test', slug: 'x' }), 'saved');
  assert.equal((await db.submissionById(id)).error, 'github: 502');
});

test('a refusal after the draft keeps the submission too', async () => {
  github = (method, p, h, b) => (method === 'POST' && p.endsWith('/pulls') ? refuses() : works(method, p, h, b));
  const id = await row();
  assert.equal(await submissions.processSubmission(id, { name: 'x', url: 'https://x.example.test', slug: 'x' }), 'saved');
  assert.ok(calls.includes('draft'));
});

test('no draft to be had keeps the submission, with a mail of its own', async () => {
  const run = async () => {
    const id = await row();
    assert.equal(await submissions.processSubmission(id, { name: 'x', url: 'https://x.example.test', slug: 'x' }), 'saved');
    return (await db.submissionById(id)).error;
  };
  ai = () => [402, { error: { message: 'Insufficient credits' } }];
  assert.equal(await run(), 'ai: 402 Insufficient credits');
  ai = () => [200, { error: { message: 'Upstream fault' } }];
  assert.equal(await run(), 'ai: 200 Upstream fault');
  ai = () => [200, { choices: [{ error: { message: 'Cut off' }, message: { content: '' } }] }];
  assert.equal(await run(), 'ai: 200 Cut off');
  ai = () => [502, '<html>bad gateway</html>'];
  assert.equal(await run(), 'ai: 502');
  ai = () => {
    throw new DOMException(`timed out with ${process.env.OPENROUTER_API_KEY}`, 'TimeoutError');
  };
  assert.equal(await run(), 'ai: no answer (TimeoutError)');
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /no AI draft/);
  assert.match(mails[0].html, /402 Insufficient credits/);
  assert.equal((await db.rerunnableSubmissions()).length, 5);

  // GitHub's daily mail is not used up by it.
  github = refuses;
  await run();
  assert.equal(mails.length, 2);
  assert.match(mails[1].subject, /GitHub/);
  assert.ok(!logged.join().includes('timed out with'));
});

test('a rerun without a draft to be had stops at the first row, loses none and sends one mail', async () => {
  const ids = [await row({ status: 'failed', error: 'the pipeline hit an error, nothing you did wrong' })];
  for (let i = 0; i < 4; i += 1) ids.push(await row({ status: 'saved' }));
  ai = () => [402, { error: { message: 'Insufficient credits' } }];
  for (let click = 1; click <= 3; click += 1) {
    await (await submissions.rerunSubmissions()).finished;
    assert.equal(calls.filter((c) => c === 'draft').length, click);
    assert.deepEqual(new Set((await db.rerunnableSubmissions()).map((r) => r.id)), new Set(ids));
  }
  assert.equal(mails.length, 1);
});

test('a draft that arrives but fails is a failure of its own: no mail, not up for a rerun', async () => {
  draft = 'no json at all';
  const id = await row();
  assert.equal(await submissions.processSubmission(id, { name: 'x', url: 'https://x.example.test', slug: 'x' }), 'failed');
  assert.equal(mails.length, 0);
  assert.deepEqual(await db.rerunnableSubmissions(), []);
});

test('with GitHub answering, a submission still ends as a pull request', async () => {
  const name = fresh();
  const sent = await send(name);
  const end = await settled(sent.body.id);
  assert.equal(end.status, 'done');
  assert.equal(end.prUrl, openPrs.get(submissions.slugify(name)));
  assert.equal(mails.length, 0);
});

test('what is up for a rerun: saved rows, and since 28 Oct old failures and rows left half way', async () => {
  const OLD = 'the pipeline hit an error, nothing you did wrong';
  const since = Date.UTC(2026, 9, 28);
  const saved = await row({ status: 'saved', error: '403' });
  const failed = await row({ status: 'failed', error: OLD, created_at: since });
  await row({ status: 'failed', error: OLD, created_at: since - 1 });
  await row({ status: 'failed', error: 'the draft did not work out, nothing you did wrong' });
  await row({ status: 'rejected', error: 'a joke' });
  await row({ status: 'done' });
  await row(); // being worked right now
  const stuck = await row({ created_at: Math.max(since, Date.now() - 11 * 60 * 1000) });
  await row({ created_at: since - 1 });
  const ids = (await db.rerunnableSubmissions()).map((r) => r.id);
  assert.deepEqual(new Set(ids), new Set([saved, failed, stuck]));
  assert.equal(ids[0], stuck); // longest untouched first
});

test('a click takes the few that waited longest, one after the other', async () => {
  const ids = [];
  for (let i = 0; i < submissions.RERUN_STEP + 1; i += 1) {
    ids.push(await row({ status: 'saved' }));
    await new Promise((r) => setTimeout(r, 3));
  }
  const run = await submissions.rerunSubmissions();
  assert.equal(run.names.length, submissions.RERUN_STEP);
  assert.deepEqual(await submissions.rerunSubmissions(), { busy: true });
  await run.finished;
  assert.deepEqual(await Promise.all(ids.map(statusOf)), ['done', 'done', 'done', 'saved']);
  // One at a time: a draft starts only after the pull request before it.
  const order = calls.filter((c) => c === 'draft' || c === 'github POST /repos/canivibecodeit/canivibecodeit/pulls');
  assert.deepEqual(order.map((c) => (c === 'draft' ? 'draft' : 'pr')), ['draft', 'pr', 'draft', 'pr', 'draft', 'pr']);
});

test('while GitHub still refuses, a click starts nothing', async () => {
  const id = await row({ status: 'saved' });
  github = refuses;
  assert.deepEqual(await submissions.rerunSubmissions(), { refused: '403 Forbidden for <this> bot' });
  assert.equal(await statusOf(id), 'saved');
  assert.equal(calls.length, 1);
  // and the next click is not told that a run is going
  assert.ok((await submissions.rerunSubmissions()).refused);
});

test('a run stops at the first row GitHub does not take, and that row goes to the back', async () => {
  const first = await row({ status: 'saved' });
  await new Promise((r) => setTimeout(r, 3));
  const second = await row({ status: 'saved' });
  github = (method, p, h, b) => (method === 'POST' && p.endsWith('/pulls') ? refuses() : works(method, p, h, b));
  await (await submissions.rerunSubmissions()).finished;
  assert.equal(calls.filter((c) => c === 'draft').length, 1);
  assert.deepEqual((await db.rerunnableSubmissions()).map((r) => r.id), [second, first]);
});

test('a rerun pays for no draft when the app is listed, in review or being worked', async () => {
  const listed = await row({ app_name: 'Calendly', status: 'saved' });
  const sameSite = await row({ status: 'saved', app_url: 'https://www.calendly.com/x' });
  const reviewed = await row({ status: 'saved' });
  openPrs.set((await db.submissionById(reviewed)).slug, 'https://github.com/canivibecodeit/canivibecodeit/pull/9');
  await (await submissions.rerunSubmissions()).finished;
  assert.deepEqual(await Promise.all([listed, sameSite, reviewed].map(statusOf)), ['duplicate', 'duplicate', 'duplicate']);
  assert.equal((await db.submissionById(reviewed)).pr_url, 'https://github.com/canivibecodeit/canivibecodeit/pull/9');

  const name = fresh();
  const waiting = await row({ app_name: name, status: 'saved' });
  await row({ app_name: name }); // the same app, sent again just now
  await (await submissions.rerunSubmissions()).finished;
  assert.equal(await statusOf(waiting), 'saved');
  assert.ok(!calls.includes('draft'));
});

test('a stored address that cannot be read ends its row, and the click goes on', async () => {
  const broken = await row({ status: 'saved', app_url: 'no address' });
  await new Promise((r) => setTimeout(r, 3));
  const next = await row({ status: 'saved' });
  await (await submissions.rerunSubmissions()).finished;
  assert.deepEqual([await statusOf(broken), await statusOf(next)], ['failed', 'done']);
  assert.deepEqual(await db.rerunnableSubmissions(), []);
});

test('a row that changed after the click read it is left alone', async () => {
  // While the first row runs, someone else settles the second one, and the
  // third one was run and refused by someone else: saved as before, but later.
  const ids = [];
  for (let i = 0; i < 3; i += 1) {
    ids.push(await row({ status: 'saved' }));
    await new Promise((r) => setTimeout(r, 3));
  }
  const run = await submissions.rerunSubmissions();
  await db.updateSubmission(ids[1], { status: 'rejected' });
  await db.updateSubmission(ids[2], { status: 'saved' });
  await run.finished;
  assert.deepEqual(await Promise.all(ids.map(statusOf)), ['done', 'rejected', 'saved']);
  assert.equal(openPrs.size, 1);
});

test('a row is taken once', async () => {
  const id = await row({ status: 'saved' });
  const read = await db.submissionById(id);
  assert.equal(await db.claimSubmission(read), true);
  assert.equal(await db.claimSubmission(read), false);
});

test('the admin endpoint: token only, by id or the next few, form and JSON', async () => {
  const post = (fields, { type = 'application/json', cookie } = {}) =>
    admin.POST({
      request: new Request('http://localhost/api/submit/admin', {
        method: 'POST',
        headers: { 'content-type': type },
        body: type === 'application/json' ? JSON.stringify(fields) : new URLSearchParams(fields).toString(),
      }),
      clientAddress: '10.2.2.2',
      cookies: { get: () => (cookie ? { value: cookie } : undefined) },
    });
  const a = await row({ status: 'saved' });
  const b = await row({ status: 'saved' });
  assert.equal((await post({ id: b })).status, 404);
  assert.equal((await post({ id: b, token: 'wrong' })).status, 404);
  assert.equal(calls.length, 0);

  assert.equal((await post({ id: b, token: process.env.ADMIN_TOKEN })).status, 200);
  await until(async () => (await statusOf(b)) === 'done');
  assert.equal(await statusOf(a), 'saved');

  const form = await until(async () => {
    const res = await post({}, { type: 'application/x-www-form-urlencoded', cookie: process.env.ADMIN_TOKEN });
    return res.headers.get('location').includes('still') ? null : res;
  });
  assert.equal(form.status, 303);
  assert.match(form.headers.get('location'), /^\/admin\/submissions\?msg=started/);
  await until(async () => (await statusOf(a)) === 'done');
  const empty = await until(async () => {
    const res = await post({ token: process.env.ADMIN_TOKEN });
    return res.status === 409 ? null : res;
  });
  assert.equal(empty.status, 404);

  for (let i = 0; i < 8; i += 1) await post({});
  assert.equal((await post({})).status, 429);
});

test('the admin endpoint takes nothing from another site, the right token or not', async () => {
  const id = await row({ status: 'saved' });
  process.env.SITE_URL = 'https://site.example.test';
  try {
    const post = (origin) =>
      admin.POST({
        request: new Request('https://site.example.test/api/submit/admin', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', origin },
          body: new URLSearchParams({ id }).toString(),
        }),
        clientAddress: '10.4.4.4',
        cookies: { get: () => ({ value: process.env.ADMIN_TOKEN }) },
      });
    assert.equal((await post('https://other.example.test')).status, 403);
    assert.equal(calls.length, 0);
    assert.equal(await statusOf(id), 'saved');
    assert.equal((await post('https://site.example.test')).status, 303);
    await until(async () => (await statusOf(id)) === 'done');
  } finally {
    delete process.env.SITE_URL;
  }
});

test('the repo-owner check asks again without the token when the token is refused', async () => {
  const { getAuth } = await import('../src/lib/auth.js');
  const build = await import('../src/pages/api/build.js');
  const ctx = await (await getAuth()).$context;
  const user = await ctx.internalAdapter.createUser({ name: 'Ann', email: `${randomUUID()}@example.test`, emailVerified: true });
  await ctx.internalAdapter.createAccount({ userId: user.id, providerId: 'github', accountId: '4242' });

  const auths = [];
  const post = async (owner) => {
    const media = `bm_${randomUUID().replace(/[^a-z2-9]/g, '').padEnd(10, 'a').slice(0, 10)}`;
    await db.insertBuildMedia({ id: media, user_id: user.id, key: `${media}.png`, created_at: Date.now() });
    const res = await build.POST({
      request: new Request('http://localhost/api/build', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: `Thing by ${owner}`, one_liner: 'does the thing', goes: 'one', prompt: 'build me the thing please',
          where_broke: 'nothing yet', tool: 'claude', repo_url: `https://github.com/${owner}/thing`, media: [media], handle: 'ann-made-up',
        }),
      }),
      locals: { user },
      clientAddress: '10.3.3.3',
    });
    const out = await res.json();
    assert.equal(res.status, 201, JSON.stringify(out));
    return (await db.buildById(out.id)).by_owner;
  };
  github = (_m, p, headers) => {
    auths.push(headers.has('authorization'));
    if (headers.has('authorization')) return refuses();
    if (p === '/user/4242') return [200, { login: 'Ann-Codes' }];
    return p === '/orgs/ann-org/public_members/Ann-Codes' ? [204] : [404, {}];
  };
  assert.equal(await post('ann-codes'), 1);
  assert.equal(await post('ann-org'), 1);
  assert.equal(await post('someone-else'), 0);

  // A token that works is used, and asked once.
  auths.length = 0;
  github = (_m, _p, headers) => {
    auths.push(headers.has('authorization'));
    return [200, { login: 'ann-codes' }];
  };
  assert.equal(await post('ann-codes'), 1);
  assert.deepEqual(auths, [true]);
});
