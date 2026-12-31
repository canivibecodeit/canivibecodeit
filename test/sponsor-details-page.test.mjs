/* /sponsor/details as a buyer sees it, rendered for each state of a purchase.
   Throwaway SQLite, or Postgres when DATABASE_URL points at a throwaway one.
   Run: npm test */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { getViteConfig } from 'astro/config';
import { createServer } from 'vite';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-details-'));
process.env.DATA_DIR = dir;
const DAY = 24 * 60 * 60 * 1000;

let server, db, render;
before(async () => {
  const config = await getViteConfig({
    cacheDir: path.join(dir, 'vite'),
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  })({ mode: 'production', command: 'serve' });
  server = await createServer(config);
  db = await server.ssrLoadModule('/src/lib/db.js');
  const { experimental_AstroContainer } = await server.ssrLoadModule('astro/container');
  const page = (await server.ssrLoadModule('/src/pages/sponsor/details.astro')).default;
  const container = await experimental_AstroContainer.create();
  render = async (token) => {
    const html = await container.renderToString(page, { request: new Request(`https://example.test/sponsor/details?t=${token}`) });
    return html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  };
});
after(async () => {
  await server?.close();
  rmSync(dir, { recursive: true, force: true });
});

const made = [];
async function purchase(slot, status, fields = {}) {
  const p = { id: crypto.randomUUID(), slot_id: slot, status: 'hold', amount_cents: 100000, details_token: crypto.randomUUID(), created_at: Date.now(), hold_expires_at: Date.now() + DAY };
  await db.insertPurchase(p);
  await db.updatePurchase(p.id, { status, email: 'buyer@example.test', paid_at: Date.now(), ...fields });
  made.push(p.id);
  return p.details_token;
}
const clear = async () => {
  for (const id of made.splice(0)) await db.updatePurchase(id, { status: 'expired', ends_at: Date.now() - 1 });
};

test('a second slot: the page names the first one, before and after the details are sent', async () => {
  await purchase('L2', 'live', { starts_at: Date.now() - DAY, ends_at: Date.now() + DAY });
  for (const status of ['paid', 'submitted']) {
    assert.match(await render(await purchase('L4', status)), /You already have slot L2, so this is one more\. If you meant to buy only one, email/, status);
  }
  await clear();
  const only = await render(await purchase('L4', 'paid'));
  assert.match(only, /Paid\. Now, who are you\?/);
  assert.doesNotMatch(only, /You already have/);
  await clear();
});

test('a refunded payment says so, and only that', async () => {
  const text = await render(await purchase('L2', 'refunded_conflict'));
  assert.match(text, /Refunded\. Slot L2 was already paid for when this payment landed/);
  assert.doesNotMatch(text, /Nothing to do here|product name/);
  const rejected = await render(await purchase('L2', 'rejected'));
  assert.match(rejected, /Nothing to do here\./);
  assert.doesNotMatch(rejected, /Refunded\./);
  await clear();
});
