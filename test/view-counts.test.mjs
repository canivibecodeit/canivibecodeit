/* View counts of the house ad and the rec cards: written in batches, with the
   totals one write per view gave. Throwaway SQLite, or Postgres when
   DATABASE_URL points at a throwaway one. Run: npm test */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-views-'));
process.env.DATA_DIR = dir;

let db, views, rec, tap, guard;
before(async () => {
  db = await import('../src/lib/db.js');
  views = await import('../src/lib/view-counts.js');
  rec = await import('../src/lib/rec.js');
  tap = await import('../src/lib/tap.js');
  guard = await import('../src/lib/flood-guard.js');
});
after(() => rmSync(dir, { recursive: true, force: true }));

const total = async (src) =>
  (await db.recImpressionRows()).filter((r) => r.src === src).reduce((n, r) => n + r.count, 0);
const BROWSER = 'Mozilla/5.0 Chrome/140';

test('many views are one write each surface, with the same total', async () => {
  const writes = [];
  const record = (...args) => {
    writes.push(args);
    return db.recImpression(...args);
  };
  const before = [await total('tap:rail'), await total('alt_hub')];
  for (let i = 0; i < 500; i += 1) tap.countTapImpression('rail', BROWSER);
  for (let i = 0; i < 20; i += 1) rec.countImpression('alt_hub');
  tap.countTapImpression('rail', 'Googlebot/2.1');
  tap.countTapImpression('nowhere', BROWSER);
  rec.countImpression('nowhere');
  await views.flushViews({ record });
  assert.deepEqual([await total('tap:rail'), await total('alt_hub')], [before[0] + 500, before[1] + 20]);
  assert.deepEqual(writes.map(([src, , n]) => [src, n]), [['tap:rail', 500], ['alt_hub', 20]]);

  // Added to the row that is there, and nothing is written twice.
  tap.countTapImpression('rail', BROWSER);
  await views.flushViews({ record });
  await views.flushViews({ record });
  assert.equal(await total('tap:rail'), before[0] + 501);
  assert.equal(writes.length, 3);
});

test('a failed write keeps its counts, and views during a write are kept too', async () => {
  const realError = console.error;
  const lines = [];
  console.error = (...a) => lines.push(a.join(' '));
  const a = `test-a-${process.pid}`;
  const b = `test-b-${process.pid}`;
  try {
    for (let i = 0; i < 3; i += 1) views.countView(a);
    views.countView(b);
    await views.flushViews({
      record: async (src, day, n) => {
        if (src === a) throw new Error('database away');
        views.countView(b);
        await db.recImpression(src, day, n);
      },
    });
    assert.deepEqual([await total(a), await total(b)], [0, 1]);
    assert.deepEqual(lines, ['view count flush failed: database away']);
    views.countView(a);
    await views.flushViews();
    assert.deepEqual([await total(a), await total(b)], [4, 2]);
  } finally {
    console.error = realError;
  }
});

test('copies count what their render counted, compressed or not', async () => {
  const cfg = guard.floodConfig();
  const visit = (headers) => {
    const request = new Request('https://site.test/', { headers: { 'user-agent': BROWSER, 'x-forwarded-for': '203.0.113.60', ...headers } });
    const context = { request, url: new URL(request.url), locals: { user: null }, isPrerendered: false };
    return guard.guardPage(context, async () => {
      tap.countTapImpression('home', BROWSER);
      context.locals.counted.push({ k: 'tap', placement: 'home' });
      return new Response('<html>home</html>', { headers: { 'Content-Type': 'text/html' } });
    });
  };
  guard._reset();
  const before = await total('tap:home');
  let copies = 0;
  for (let i = 0; i < cfg.busyRequests + 20; i += 1) {
    const res = await visit(i % 2 ? { 'accept-encoding': 'gzip' } : {});
    if (res.headers.get('X-Served') === 'copy') copies += 1;
    await res.arrayBuffer();
    await new Promise((r) => setTimeout(r, 1));
  }
  assert.ok(copies >= 20, `${copies} copies`);
  await views.flushViews();
  assert.equal(await total('tap:home'), before + cfg.busyRequests + 20);
});

test('a stop by SIGTERM writes what is left and still ends by that signal', async () => {
  const src = `test-stop-${process.pid}`;
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { countView } = await import(process.argv[1]);
       for (let i = 0; i < 7; i += 1) countView(process.argv[2]);
       setInterval(() => {}, 1000);
       console.log('counted');`,
      new URL('../src/lib/view-counts.js', import.meta.url).href,
      src,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] }
  );
  await once(child.stdout, 'data');
  const at = Date.now();
  child.kill('SIGTERM');
  const [code, signal] = await once(child, 'exit');
  assert.deepEqual([code, signal], [null, 'SIGTERM']);
  assert.ok(Date.now() - at < 3000);
  assert.equal(await total(src), 7);
});
