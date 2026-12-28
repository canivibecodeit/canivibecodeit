/* Adding a new digest address to Resend: a busy or unreachable Resend is
   tried again a few times, a refusal is not, and the log never names anyone.
   Fake Resend behind globalThis.fetch; nothing leaves this process. */
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

process.env.RESEND_API_KEY = 're_test_fake';
process.env.RESEND_AUDIENCE_ID = 'aud_test';
const { deleteResendContact, mirrorToResend, setResendSubscribed } = await import('../src/lib/mail.js');

const EMAIL = 'someone@example.test';
const waits = [1, 1, 1];
const realFetch = globalThis.fetch;
const realError = console.error;
let answers, posts, logged;

beforeEach(() => {
  answers = [];
  posts = [];
  logged = [];
  console.error = (...a) => logged.push(a.join(' '));
  globalThis.fetch = async (url, init) => {
    if (init.method !== 'POST') return new Response('{}');
    posts.push(JSON.parse(init.body));
    const a = answers.length > 1 ? answers.shift() : answers[0];
    if (typeof a === 'number') return new Response('{}', { status: a });
    throw a;
  };
});
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

const timeout = Object.assign(new Error(`timeout for ${EMAIL}`), { name: 'TimeoutError' });

test('429, 5xx, timeouts and lost connections are tried again until one lands', async () => {
  answers = [429, 503, timeout, 201];
  await mirrorToResend(EMAIL, { waits });
  assert.deepEqual(posts, Array(4).fill({ email: EMAIL }));
  assert.deepEqual(logged, []);
});

test('it gives up after a few tries and logs that without the address', async () => {
  for (const [bad, says] of [[500, /answered 500/], [timeout, /timed out/], [new TypeError(`fetch failed ${EMAIL}`), /could not be reached/]]) {
    posts.length = logged.length = 0;
    answers = [bad];
    await mirrorToResend(EMAIL, { waits });
    assert.equal(posts.length, 4);
    assert.equal(logged.length, 1);
    assert.match(logged[0], says);
    assert.ok(!logged[0].includes('example.test'));
  }
});

test('a refusal is logged and not tried again', async () => {
  answers = [422];
  await mirrorToResend(EMAIL, { waits });
  assert.equal(posts.length, 1);
  assert.match(logged[0], /answered 422/);
});

test('someone who opts out or leaves between two tries is not added after all', async () => {
  for (const change of [() => setResendSubscribed(EMAIL, false), () => deleteResendContact(EMAIL)]) {
    posts.length = 0;
    answers = [500];
    const adding = mirrorToResend(EMAIL, { waits: [40, 40] });
    await new Promise((r) => setTimeout(r, 5));
    await change();
    await adding;
    assert.equal(posts.length, 1);
  }
});

test('someone who leaves while the request is out is taken off again; a changed setting is not', async () => {
  const list = new Set();
  const flaky = globalThis.fetch;
  for (const [change, onList] of [[() => deleteResendContact(EMAIL), false], [() => setResendSubscribed(EMAIL, true), true]]) {
    list.clear();
    let arrive;
    globalThis.fetch = async (url, init) => {
      if (init.method === 'POST') {
        await new Promise((r) => { arrive = r; });
        list.add(EMAIL);
      } else if (init.method === 'DELETE') list.delete(EMAIL);
      return new Response('{}');
    };
    const adding = mirrorToResend(EMAIL, { waits });
    await change();
    arrive();
    await adding;
    assert.equal(list.has(EMAIL), onList);
  }
  globalThis.fetch = flaky;
});

test('someone who leaves and comes back stays on the list, whichever request is answered last', async () => {
  const list = new Set();
  const flaky = globalThis.fetch;
  // [what they do after leaving, are they on the list in the end]
  for (const [again, onList] of [
    [() => mirrorToResend(EMAIL, { waits }), true],
    [() => setResendSubscribed(EMAIL, true), true],
    [() => setResendSubscribed(EMAIL, false), false],
    [() => mirrorToResend(EMAIL, { waits }).then(() => deleteResendContact(EMAIL)), false],
  ]) {
    list.clear();
    let first;
    globalThis.fetch = async (url, init) => {
      if (init.method === 'POST' && !first) await new Promise((r) => { first = r; });
      if (init.method === 'POST' || (init.method === 'PATCH' && list.has(EMAIL))) {
        if (JSON.parse(init.body).unsubscribed) list.delete(EMAIL);
        else list.add(EMAIL);
      } else if (init.method === 'DELETE') list.delete(EMAIL);
      else return new Response('{}', { status: 404 });
      return new Response('{}');
    };
    const adding = mirrorToResend(EMAIL, { waits });
    await deleteResendContact(EMAIL);
    await again();
    first();
    await adding;
    assert.equal(list.has(EMAIL), onList, String(again));
  }
  globalThis.fetch = flaky;
});

test('the caller is not held up', async () => {
  answers = [500];
  const t = Date.now();
  const adding = mirrorToResend(EMAIL, { waits });
  assert.ok(Date.now() - t < 50);
  await adding; // before the real fetch is back
});
