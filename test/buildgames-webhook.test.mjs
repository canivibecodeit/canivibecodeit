/* The Build Games webhook when something fails: an event that could not be
   handled comes back, a clear that was cut off half way is finished once, a
   part refund leaves the board alone, and rows from before the marker column
   are never touched.
   Throwaway SQLite, or Postgres when DATABASE_URL points at a throwaway one;
   a fake mail API behind globalThis.fetch. Run: npm test */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const dir = mkdtempSync(path.join(tmpdir(), 'cvci-bgw-'));
const PG = !!process.env.DATABASE_URL;
process.env.DATA_DIR = dir;
process.env.STRIPE_BUILDGAMES_WEBHOOK_SECRET = 'whsec_bg_test';
process.env.RESEND_API_KEY = 're_test_fake';
process.env.DIGEST_ALERT_EMAIL = 'rob@example.test';
delete process.env.RESEND_AUDIENCE_ID;

const mails = [];
const toRob = (re) => mails.filter((m) => m.to === 'rob@example.test' && re.test(m.subject));
const receipts = () => mails.filter((m) => /^receipt/.test(m.subject));
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('https://api.resend.com/')) throw new Error(`unexpected request to ${url}`);
  mails.push(JSON.parse(init.body));
  return new Response('{}', { status: 200 });
};

let db, webhook, payments, bg;
before(async () => {
  db = await import('../src/lib/db.js');
  bg = await import('../src/lib/buildgames.js');
  payments = await import('../src/lib/buildgames-payments.js');
  webhook = await import('../src/pages/api/thebuildgames/webhook.js');
});
after(() => {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mails.length = 0;
});

async function deliver(type, object, { expect = 200, id = `evt_${crypto.randomUUID()}` } = {}) {
  const raw = JSON.stringify({ id, type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', process.env.STRIPE_BUILDGAMES_WEBHOOK_SECRET).update(`${t}.${raw}`).digest('hex');
  const res = await webhook.POST({
    request: new Request('https://example.test/api/thebuildgames/webhook', {
      method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${sig}` }, body: raw,
    }),
  });
  assert.equal(res.status, expect, `${type} answered ${res.status}`);
}

// A bid waiting for its payment, and the session that pays it.
async function bid(extra = {}) {
  const sponsorId = bg.newSponsorId();
  const id = bg.newPaymentId();
  await db.insertBgSponsor({
    id: sponsorId, link: `https://${sponsorId.replace('_', '')}.test/`, host: `${sponsorId.replace('_', '')}.test`, tagline: null, icon_url: null,
    status: 'held', held_reason: 'awaiting first cleared payment', created_at: Date.now(),
  });
  await db.insertBgPayment({
    id, sponsor_id: sponsorId, amount_cents: 5000, status: 'pending', processor_ref: null,
    proposed_tagline: 'Things for builders', proposed_status: 'active', created_at: Date.now(), ...extra,
  });
  const session = {
    id: `cs_${id}`, payment_status: 'paid', payment_intent: `pi_${id}`, amount_total: 5000, currency: 'usd',
    metadata: { kind: 'buildgames', payment_id: id }, customer_details: { email: 'payer@example.test' },
  };
  return { id, sponsorId, session };
}

// Updates of one row that fail, on either driver.
async function failing(table, cond, run) {
  const raw = await db.authDatabase();
  if (PG) {
    await raw.query(`CREATE OR REPLACE FUNCTION cvci_test_bgfail() RETURNS trigger AS $$
      BEGIN IF ${cond} THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await raw.query(`CREATE TRIGGER cvci_test_bgfail BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION cvci_test_bgfail()`);
  } else {
    raw.exec(`CREATE TRIGGER cvci_test_bgfail BEFORE UPDATE ON ${table} WHEN ${cond}
      BEGIN SELECT RAISE(ABORT, 'injected failure'); END`);
  }
  try {
    await run();
  } finally {
    if (PG) await raw.query(`DROP TRIGGER cvci_test_bgfail ON ${table}`);
    else raw.exec('DROP TRIGGER cvci_test_bgfail');
  }
}

test('a payment clears once, with one receipt, however often it is delivered', async () => {
  const { id, sponsorId, session } = await bid();
  await Promise.all([deliver('checkout.session.completed', session), deliver('checkout.session.completed', session)]);
  await deliver('checkout.session.completed', session);
  const p = await db.bgPaymentById(id);
  assert.equal(p.status, 'cleared');
  assert.equal(p.settle_pending, null);
  assert.equal((await db.bgSponsorById(sponsorId)).status, 'active');
  assert.equal(receipts().length, 1);
  assert.equal(toRob(/new placement/).length, 1);
});

test('a clear that cannot be written answers 500 and Rob hears once; the redelivery clears it', async () => {
  const { id, sponsorId, session } = await bid();
  const evt = `evt_${crypto.randomUUID()}`;
  await failing('buildgames_payments', `OLD.id = '${id}'`, async () => {
    await deliver('checkout.session.completed', session, { expect: 500, id: evt });
    await deliver('checkout.session.completed', session, { expect: 500, id: evt });
  });
  assert.equal((await db.bgPaymentById(id)).status, 'pending');
  assert.equal(toRob(/webhook event failed/).length, 1);
  assert.equal(toRob(/REUSED/).length, 0);
  await deliver('checkout.session.completed', session, { id: evt });
  assert.equal((await db.bgPaymentById(id)).status, 'cleared');
  assert.equal((await db.bgSponsorById(sponsorId)).status, 'active');
  assert.equal(receipts().length, 1);
});

test('a clear cut off before the placement is listed: the redelivery lists it, once', async () => {
  const { id, sponsorId, session } = await bid();
  await failing('buildgames_sponsors', `OLD.id = '${sponsorId}'`, () =>
    deliver('checkout.session.completed', session, { expect: 500 }));
  assert.equal((await db.bgPaymentById(id)).status, 'cleared');
  assert.equal((await db.bgSponsorById(sponsorId)).first_cleared_at, null);
  assert.equal(receipts().length, 0);
  await deliver('checkout.session.completed', session);
  const listed = await db.bgSponsorById(sponsorId);
  assert.equal(listed.status, 'active');
  assert.equal(listed.claimed_by, id);
  await deliver('checkout.session.completed', session);
  assert.deepEqual(await db.bgSponsorById(sponsorId), listed);
  assert.equal(receipts().length, 1);
  assert.equal(await db.bgSponsorClearedTotal(sponsorId), 5000);
});

test('a clear cut off after the placement is listed keeps what the payer changed since', async () => {
  const { id, sponsorId, session } = await bid({ proposed_icon_src: 'https://icon.test/a.png' });
  await failing('buildgames_payments', `OLD.id = '${id}' AND OLD.status = 'cleared'`, () =>
    deliver('checkout.session.completed', session, { expect: 500 }));
  await db.updateBgSponsor(sponsorId, { icon_url: 'https://icon.test/mine.webp', tagline: 'Mine' });
  await deliver('checkout.session.completed', session);
  const s = await db.bgSponsorById(sponsorId);
  assert.equal(s.icon_url, 'https://icon.test/mine.webp');
  assert.equal(s.tagline, 'Mine');
  assert.equal((await db.bgPaymentById(id)).settle_pending, null);
  assert.equal(receipts().length, 1);
});

test('a reference that has cleared another payment is still refused, answered 200 and reported', async () => {
  const a = await bid();
  const b = await bid();
  await deliver('checkout.session.completed', a.session);
  await deliver('checkout.session.completed', { ...b.session, payment_intent: a.session.payment_intent });
  assert.equal((await db.bgPaymentById(b.id)).status, 'pending');
  assert.equal(toRob(/REUSED/).length, 1);
  assert.equal(receipts().length, 1);
});

test('a part refund leaves the placement and the amount alone and tells Rob; a full one takes it off', async () => {
  const { id, sponsorId, session } = await bid();
  await deliver('checkout.session.completed', session);
  const charge = { payment_intent: session.payment_intent, amount: 5000 };
  await deliver('charge.refunded', { ...charge, amount_refunded: 1250, refunded: false });
  assert.equal((await db.bgPaymentById(id)).status, 'cleared');
  assert.equal(await db.bgSponsorClearedTotal(sponsorId), 5000);
  assert.equal(toRob(/partial refund · \$12\.50 of \$50\.00/).length, 1);
  await deliver('charge.refunded', { ...charge, amount_refunded: 5000, refunded: true });
  assert.equal((await db.bgPaymentById(id)).status, 'reversed');
  assert.equal(toRob(/games refund/).length, 1);
});

test('a checkout that completes without being paid: Rob hears once, nothing is listed', async () => {
  for (const status of ['unpaid', 'no_payment_required']) {
    const { id, sponsorId, session } = await bid();
    mails.length = 0;
    const s = { ...session, payment_status: status };
    await Promise.all([deliver('checkout.session.completed', s), deliver('checkout.session.completed', s)]);
    await deliver('checkout.session.completed', s);
    assert.equal(mails.length, 1);
    assert.equal(toRob(status === 'unpaid' ? /NOT PAID yet/ : /without a payment/).length, 1);
    assert.equal((await db.bgPaymentById(id)).status, 'pending');
    assert.equal((await db.bgSponsorById(sponsorId)).first_cleared_at, null);
    // The same checkout arriving as paid clears as usual.
    await deliver('checkout.session.completed', session);
    assert.equal((await db.bgPaymentById(id)).status, 'cleared');
  }
});

test('a refund that cannot be written answers 500; the redelivery takes the payment off', async () => {
  const { id, session } = await bid();
  await deliver('checkout.session.completed', session);
  const charge = { payment_intent: session.payment_intent, amount: 5000, amount_refunded: 5000, refunded: true };
  await failing('buildgames_payments', `OLD.id = '${id}'`, () => deliver('charge.refunded', charge, { expect: 500 }));
  await deliver('charge.refunded', charge);
  assert.equal((await db.bgPaymentById(id)).status, 'reversed');
});

test('payments from before the marker column are never listed, credited or mailed again', async () => {
  // Cleared by the code before this change, the last one cut off half way.
  const rows = [];
  for (const claimed of [true, false]) {
    const b = await bid();
    await db.reverseBgPaymentAtomic(b.id); // stand-in row; the old one follows
    const id = bg.newPaymentId();
    const session = { ...b.session, payment_intent: `pi_${id}`, metadata: { kind: 'buildgames', payment_id: id } };
    await db.insertBgPayment({
      id, sponsor_id: b.sponsorId, amount_cents: 5000, status: 'cleared', processor_ref: session.payment_intent,
      proposed_tagline: 'Old', proposed_status: 'active', created_at: Date.now(),
    });
    if (claimed) await db.claimFirstClear(b.sponsorId, 'Old', 'active', null, 'old@example.test', Date.now(), id);
    rows.push({ id, sponsorId: b.sponsorId, session });
  }
  const state = async () => Promise.all(rows.map(async (r) => [await db.bgPaymentById(r.id), await db.bgSponsorById(r.sponsorId)]));
  const was = await state();
  assert.ok(was.every(([p]) => p.settle_pending === null));
  for (const r of rows) {
    await Promise.all([deliver('checkout.session.completed', r.session), deliver('checkout.session.completed', r.session)]);
    assert.equal(await payments.clearPayment(r.id, { capturedCents: 5000, processorRef: r.session.payment_intent }), false);
  }
  assert.deepEqual(await state(), was);
  assert.equal(mails.length, 0);
});

test('a boot that adds the column leaves every old payment as it was', () => {
  const env = { ...process.env, DATA_DIR: mkdtempSync(path.join(dir, 'old-')) };
  delete env.DATABASE_URL;
  const node = (code) => execFileSync(process.execPath, ['--input-type=module', '-e', `
    const db = await import('./src/lib/db.js'); const raw = await db.authDatabase();
    const all = () => JSON.stringify(raw.prepare('SELECT * FROM buildgames_payments ORDER BY id').all());
    ${code}; process.exit(0)`], { cwd: new URL('..', import.meta.url), env }).toString();
  const old = node(`
    for (const [i, status] of ['pending', 'cleared', 'reversed'].entries())
      await db.insertBgPayment({ id: 'bgp_old' + i, sponsor_id: 's', amount_cents: 5000, status, processor_ref: 'pi_' + i, created_at: 1 });
    raw.exec('ALTER TABLE buildgames_payments DROP COLUMN settle_pending'); console.log(all())`);
  const now = JSON.parse(node('console.log(all())'));
  assert.ok(now.every((r) => r.settle_pending === null));
  assert.deepEqual(now.map(({ settle_pending, ...r }) => r), JSON.parse(old));
});
