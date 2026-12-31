/* safeFetch says how much of a file arrived, and the showcase keeps only
   whole videos. https.request and fetch are stand-ins; nothing goes out.
   Run: npm test */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-fetch-'));
process.env.DATA_DIR = dir;
after(() => rmSync(dir, { recursive: true, force: true }));
const { safeFetch } = await import('../src/lib/safe-fetch.js');

// Answers by path; `declared` is the Content-Length the origin sends.
function answerWith(t, files) {
  t.mock.method(https, 'request', (url, _options, onResponse) => {
    const { body, declared } = files[url.pathname];
    const req = new EventEmitter();
    req.destroy = () => {};
    req.end = () => setImmediate(() => {
      const res = new EventEmitter();
      res.statusCode = 200;
      res.headers = { 'content-type': 'video/mp4', ...(declared == null ? {} : { 'content-length': String(declared) }) };
      let gone = false;
      res.destroy = () => { gone = true; };
      onResponse(res);
      for (let i = 0; i < body.length && !gone; i += 4) res.emit('data', body.subarray(i, i + 4));
      if (!gone) res.emit('end');
      res.emit('close');
      req.emit('close');
    });
    return req;
  });
}
const get = (maxBytes) => safeFetch(new URL('https://a.example/v.mp4'), { screen: () => null, maxBytes, timeoutMs: 1000 });

test('a whole file: its size as declared, not truncated', async (t) => {
  answerWith(t, { '/v.mp4': { body: Buffer.alloc(10), declared: 10 } });
  const res = await get(100);
  assert.deepEqual([res.body.length, res.contentLength, res.truncated], [10, 10, false]);
});

test('a file cut at the limit is marked as cut', async (t) => {
  answerWith(t, { '/v.mp4': { body: Buffer.alloc(10), declared: null } });
  const res = await get(6);
  assert.deepEqual([res.body.length, res.contentLength, res.truncated], [6, null, true]);
});

test('a connection that ends early shows in the declared size', async (t) => {
  answerWith(t, { '/v.mp4': { body: Buffer.alloc(10), declared: 25 } });
  const res = await get(100);
  assert.deepEqual([res.body.length, res.contentLength, res.truncated], [10, 25, false]);
});

test('the showcase skips a video that arrived in part and hosts the next smaller one', async (t) => {
  const R2 = { R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'made-up', R2_BUCKET: 'b', R2_PUBLIC_BASE: 'https://media.example' };
  Object.assign(process.env, R2);
  t.after(() => Object.keys(R2).forEach((k) => delete process.env[k]));
  answerWith(t, {
    '/large.mp4': { body: Buffer.alloc(10, 'L'), declared: 25 },
    '/small.mp4': { body: Buffer.alloc(8, 'S'), declared: 8 },
  });
  const formats = [['large', 900], ['small', 300]].map(([n, bitrate]) => ({ container: 'mp4', bitrate, url: `https://a.example/${n}.mp4` }));
  const tweet = { text: 'made with it', author: { screen_name: 'maker', name: 'Maker' }, media: { all: [{ type: 'video', formats }] } };
  const puts = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).includes('api.fxtwitter.com')) return Response.json({ tweet });
    if (init?.method === 'PUT') { puts.push(String(init.body)); return new Response(null); }
    return new Response('', { status: 404 });
  });
  const { ingestXUrl } = await import('../src/lib/showcase.js');
  const out = await ingestXUrl({ modelSlug: 'test-model', url: 'https://x.com/maker/status/12345678', order: 1 });
  assert.deepEqual([out.ok, out.kind, out.hosted], [true, 'video', true]);
  assert.deepEqual(puts, ['SSSSSSSS']);
});
