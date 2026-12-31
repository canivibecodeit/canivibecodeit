import crypto from 'node:crypto';
import {
  activePurchases, insertPurchase, purchaseById, purchaseBySession, rateLimit, setSlotNextState,
  updatePurchase,
} from '../../../lib/db.js';
import { recPs, alertRob, brandShell, button, esc, sendMail, shell } from '../../../lib/mail.js';
import { json } from '../../../lib/request.js';
import {
  blocksSlot, clearCache, holdsSlot, isLive, newToken, otherSlotsOf, RUN_MS, sameBuyer, shortDate,
  siteUrl, SLOT_IDS, slotNames, SPILL_MS, usd,
} from '../../../lib/sponsors.js';
import {
  applySubscriptionUpdate, cancelAndRefund, handleInvoiceFailed, handleInvoicePaid,
  handleManualSubscriptionSession, handleSubscriptionDeleted, isSponsorKind, markCancelling,
  subscriptionFieldsFromSession, withSubLock,
} from '../../../lib/sponsor-subscriptions.js';
import { alreadyRefunded, createRefund, verifyStripeSignature } from '../../../lib/stripe.js';
import { reportUnsettledCheckout } from '../../../lib/unsettled-checkout.js';

const detailsLink = (purchase) =>
  `${siteUrl('/sponsor/details')}?t=${encodeURIComponent(purchase.details_token)}`;

/* Hand-issued payment links carry this contract in their metadata: the slot,
   and a purpose naming the kind of sale and the month the run starts.
   Their sessions have no purchase row to promote — this creates one. */
const LINK_PURPOSE_RE = /^sponsor_(renewal|public)_(\d{4})_(\d{2})$/;

// Any checkout for a card: a hand-issued link of either kind, or our own.
const isCardCheckout = ({ metadata: meta } = {}) =>
  LINK_PURPOSE_RE.test(meta?.purpose || '') || isSponsorKind(meta?.kind) || !!(meta?.purchase_id && meta.slot_id);

export async function reconcileLinkSession(session) {
  const meta = session?.metadata || {};
  const m = LINK_PURPOSE_RE.exec(meta.purpose || '');
  if (!m) return false;

  const [, kind, year, month] = m;
  /* A subscription-mode link that also carries a one-off purpose would get a
     30-day row its renewals never reach. A sponsor kind goes to the
     subscription path instead; anything else is left for Rob. */
  if (session.mode === 'subscription') {
    if (isSponsorKind(meta.kind)) return false;
    await alertRob(
      `subscription link carries a one-off purpose · ${meta.purpose}`,
      shell(
        `<p>Session <code>${esc(session.id)}</code> is a subscription but its link metadata says`
        + ` <code>purpose=${esc(meta.purpose)}</code> and no sponsor kind. Nothing was recorded.</p>`
        + `<p>Attach its subscription on <a href="${esc(siteUrl('/admin/sponsors'))}">the admin page</a>`
        + ` and fix the link's metadata (kind=sponsor_subscription_manual, slot_id, no purpose).</p>`
      )
    );
    return true;
  }
  if (session.payment_status !== 'paid') {
    console.warn(`link session ${session.id} (${meta.purpose}) not paid, ignoring`);
    return true;
  }
  // Same delivery twice: the first one already wrote the row.
  if (await purchaseBySession(session.id)) return true;

  const slotId = String(meta.slot_id || '').toUpperCase();
  if (!SLOT_IDS.includes(slotId) || Number(month) < 1 || Number(month) > 12) {
    await alertRob(
      `link payment could not be reconciled (${esc(meta.purpose)} / slot "${meta.slot_id}")`,
      shell(
        `<p>Session <code>${esc(session.id)}</code> (${esc(meta.purpose)}, ${esc(meta.sponsor || 'no name')},`
        + ` ${usd(session.amount_total)}) carries a slot or month that doesn't exist. Nothing was`
        + ` recorded; sort it by hand.</p>`
      )
    );
    return true;
  }

  const now = Date.now();
  const months = Math.max(1, Math.min(12, Number(meta.months) || 1));
  const startsAt = Date.UTC(Number(year), Number(month) - 1, 1);
  const endsAt = startsAt + RUN_MS * months;
  const email = session.customer_details?.email ?? null;

  /* One term, one payment. A second payment against the same slot and an
     overlapping term is not recorded — money moved, so a human decides which
     payment stands and refunds the other. An outgoing run spilling a few days
     into the new term is normal and doesn't count. */
  const actives = await activePurchases();
  const conflict = actives.find((o) => {
    if (o.slot_id !== slotId || o.status === 'hold') return false;
    const oStart = o.starts_at ?? 0;
    const oEnd = o.ends_at ?? Number.MAX_SAFE_INTEGER;
    if (!(oStart < endsAt && oEnd > startsAt)) return false;
    return !(oStart <= startsAt && oEnd <= startsAt + SPILL_MS);
  });
  if (conflict) {
    await alertRob(
      `link payment NOT recorded · ${slotId} already booked for that term`,
      shell(
        `<p>Session <code>${esc(session.id)}</code> (${esc(meta.purpose)},`
        + ` ${esc(meta.sponsor || email || 'no name')}, ${usd(session.amount_total)},`
        + ` payment <code>${esc(session.payment_intent || 'unknown')}</code>) overlaps existing`
        + ` purchase <code>${esc(conflict.id)}</code> (${esc(conflict.status)}).</p>`
        + `<p><b>The money HAS been taken.</b> Refund one of the two from the Stripe dashboard,`
        + ` then sort the board on <a href="${esc(siteUrl('/admin/sponsors'))}">the admin page</a>.</p>`
      )
    );
    return true;
  }

  // A renewal keeps the card that's already running in the slot; without one
  // to carry over, the buyer fills in details like any other purchase.
  const incumbent = kind === 'renewal'
    ? actives.find((o) => o.slot_id === slotId && isLive(o, now))
    : null;

  const purchase = {
    id: crypto.randomUUID(),
    slot_id: slotId,
    status: incumbent ? 'live' : 'paid',
    amount_cents: session.amount_total ?? null,
    months,
    details_token: newToken(),
    created_at: now,
    hold_expires_at: null,
    stripe_session_id: session.id,
  };
  try {
    await insertPurchase(purchase);
  } catch (err) {
    // Two deliveries racing: whoever lost the unique session id did nothing.
    // Anything else left no row: throw, so that Stripe sends the event again.
    if (await purchaseBySession(session.id)) return true;
    throw err;
  }
  try {
    await updatePurchase(purchase.id, {
      stripe_payment_intent: session.payment_intent ?? null,
      email: email ?? incumbent?.email ?? null,
      paid_at: now,
      starts_at: startsAt,
      ends_at: endsAt,
      ...(incumbent
        ? {
            name: incumbent.name,
            tagline: incumbent.tagline,
            url: incumbent.url,
            logo_url: incumbent.logo_url,
            tint: incumbent.tint,
            submitted_at: now,
            approved_at: now,
          }
        : {}),
    });
    // The next run is sold: the slot's next-run state resets so the month
    // after doesn't silently inherit "open".
    await setSlotNextState(slotId, 'pending');
  } catch (err) {
    // The row exists but is missing its term — money moved, so this must
    // never fail silently.
    console.error(`link session ${session.id} completion failed: ${err?.message || err}`);
    await alertRob(
      `link payment recorded INCOMPLETELY · ${slotId}`,
      shell(
        `<p>Purchase <code>${esc(purchase.id)}</code> for session <code>${esc(session.id)}</code>`
        + ` (${esc(meta.sponsor || email || 'no name')}, ${usd(session.amount_total)}) was inserted`
        + ` but its term and details failed to write: ${esc(err?.message || err)}.</p>`
        + `<p>It will not show on the board until fixed. Check the`
        + ` <a href="${esc(siteUrl('/admin/sponsors'))}">admin page</a>.</p>`
      )
    );
    return true;
  }
  clearCache();

  const toEmail = email ?? incumbent?.email;
  if (incumbent) {
    await sendMail({
      to: toEmail,
      subject: `locked in · ${purchase.slot_id} is yours ${shortDate(startsAt)} to ${shortDate(endsAt)}`,
      html: brandShell(
        `<p>Payment received. <b>${esc(incumbent.name)}</b> keeps slot ${esc(purchase.slot_id)}`
        + ` from ${esc(shortDate(startsAt))} to ${esc(shortDate(endsAt))}: same card, same spot,`
        + ` nothing to do.</p>`
        + `<p>Your numbers for the current run:`
        + ` <a href="${esc(`${siteUrl('/sponsor/stats')}?t=${encodeURIComponent(incumbent.details_token)}`)}">stats page</a>.`
        + ` The new run gets its own page, filling in from ${esc(shortDate(startsAt))}:`
        + ` <a href="${esc(`${siteUrl('/sponsor/stats')}?t=${encodeURIComponent(purchase.details_token)}`)}">keep this link</a>.</p>`
        + `<p style="color:#6e6e67; font-size:12px;">Want anything on the card changed for the`
        + ` new run? Reply to this email.</p>`
        + recPs('email_sponsor')
      ),
    });
  } else {
    await sendMail({
      to: toEmail,
      subject: `you're in · slot ${purchase.slot_id} just needs your card details`,
      html: brandShell(
        `<p>Payment received for slot ${esc(purchase.slot_id)}, running`
        + ` ${esc(shortDate(startsAt))} to ${esc(shortDate(endsAt))}. One step left: tell us`
        + ` what the card should say.</p>`
        + `<p>${button(detailsLink(purchase), 'finish your card')}</p>`
        + `<p style="color:#6e6e67; font-size:12px;">Name, one line, and your link. We review`
        + ` every placement by hand after that. Keep this email; it's the only copy of your link.</p>`
        + recPs('email_sponsor')
      ),
    });
  }

  await alertRob(
    `${kind} paid: ${slotId} from ${shortDate(startsAt)} · ${meta.sponsor || toEmail || 'unknown'} (${usd(session.amount_total)})`,
    shell(
      `<p>Slot ${esc(slotId)} ${esc(kind)} reconciled: ${esc(meta.sponsor || 'no name in metadata')},`
      + ` ${usd(session.amount_total)}, runs ${esc(shortDate(startsAt))}–${esc(shortDate(endsAt))}`
      + `${months > 1 ? ` (${months} runs)` : ''}.</p>`
      + (incumbent
        ? `<p>Card carried over from the current run; nothing to approve.</p>`
        : `<p>The buyer was emailed for card details. If that email bounces, their details link is:`
          + ` <a href="${esc(detailsLink(purchase))}">${esc(detailsLink(purchase))}</a></p>`)
      + `<p><a href="${esc(siteUrl('/admin/sponsors'))}">admin</a></p>`
    )
  );
  return true;
}

/* hold → paid. Called by the webhook and, when the webhook hasn't landed yet,
   by the details page off its own session lookup. The conditional update is
   what makes that safe: whichever arrives second changes nothing, unless the
   first was cut off half way; then it finishes the job (settle_pending).

   `notify` sends the "finish your card" email. The webhook sets it; the details
   page doesn't, because that visitor is already looking at the form. */
export async function promoteFromSession(session, { notify = false } = {}) {
  if (!session) return null;
  const id = session.metadata?.purchase_id || session.client_reference_id;
  // The session id is written just after the session is created, so a very fast
  // webhook can beat it into the row — the metadata is authoritative.
  const purchase = id ? await purchaseById(id) : await purchaseBySession(session.id);
  if (!purchase) return null;
  if (session.payment_status !== 'paid') {
    console.warn(
      `sponsor session ${session.id} arrived with payment_status=${session.payment_status}, not promoting`
    );
    return purchase;
  }

  // A subscription checkout: the row follows the subscription from here on.
  const subscription = session.mode === 'subscription' && (purchase.status === 'hold' || purchase.status === 'expired_hold')
    ? await subscriptionFieldsFromSession(session)
    : {};
  /* Promotions for one slot run one at a time in this process (the site runs
     as one process), each stamped with a strictly later paid_at than the one
     before. So the second payer always finds the first already committed, and
     the order on (paid_at, id) below never meets a tie it could break both
     ways. */
  return withSubLock(`slot:${purchase.slot_id}`, () => settlePromotion(purchase, session, subscription, notify));
}

let lastPaidStamp = 0;
function paidStamp() {
  lastPaidStamp = Math.max(Date.now(), lastPaidStamp + 1);
  return lastPaidStamp;
}

/* settle_pending on the row: what is still to do for a payment just taken.
   Once the refund is decided a later delivery must not decide again. */
const SETTLE_OPEN = 1;
const SETTLE_REFUND = 2;
const SETTLING = ['paid', 'submitted'];

async function settlePromotion(purchase, session, subscription, notify) {
  const now = paidStamp();
  const changed = await updatePurchase(
    purchase.id,
    {
      status: 'paid',
      paid_at: now,
      settle_pending: SETTLE_OPEN,
      stripe_session_id: session.id,
      stripe_payment_intent: session.payment_intent ?? null,
      email: session.customer_details?.email ?? null,
      ...subscription,
    },
    ['hold', 'expired_hold']
  );
  const mine = await purchaseById(purchase.id);
  // Only a row this very session paid, still marked as unfinished, goes on.
  const unfinished = mine?.settle_pending && SETTLING.includes(mine.status) && mine.stripe_session_id === session.id;
  if (!changed && !unfinished) return mine;
  clearCache();

  const email = session.customer_details?.email ?? purchase.email;

  /* Several people can be in checkout for one slot at once, so payments race.
     The winner is whoever paid first, under a strict order on (paid_at, id).
     That order is what keeps this safe: if A beats B then B cannot also beat A,
     so two payers can never both refund themselves. The only way they could
     both survive is if neither ever saw the other, so the check runs twice —
     by the second pass both rows are certainly committed and visible.

     Whoever queued first is irrelevant: a lapsed hold can be paid late, and a
     success tab can be reopened long after the slot moved on. An unpaid hold is
     never a rival — it holds nothing until it pays, and then it lands here.

     A purchase for a future run only rivals purchases whose TERM overlaps its
     own — the placement currently finishing out the slot is not a rival, and
     may spill a few days into the new term. */
  const rivalTo = (o, at) => {
    if (mine?.starts_at && mine?.ends_at) {
      if (o.status === 'hold') return false;
      const oS = o.starts_at ?? 0;
      const oE = o.ends_at ?? Number.MAX_SAFE_INTEGER;
      if (!(oS < mine.ends_at && oE > mine.starts_at)) return false;
      return !(oS <= mine.starts_at && oE <= mine.starts_at + SPILL_MS);
    }
    return blocksSlot(o, at);
  };
  /* Both sides of the comparison are STORED paid_at values, so every promotion
     sees the same strict order on (paid_at, id) and exactly one payer wins. */
  const mineAt = mine?.paid_at ?? now;
  const beatenBy = async () => {
    const at = Date.now();
    return (await activePurchases()).filter((o) => {
      if (o.slot_id !== purchase.slot_id || o.id === purchase.id) return false;
      if (!rivalTo(o, at)) return false;
      const theirs = o.paid_at ?? 0;
      return theirs < mineAt || (theirs === mineAt && o.id < purchase.id);
    });
  };
  const refundDecided = mine?.settle_pending === SETTLE_REFUND;
  let rivals = await beatenBy();
  if (rivals.length === 0) rivals = await beatenBy();

  if (rivals.length === 0 && !refundDecided) {
    // A future run just sold: reset the slot's next-run state so the month
    // after doesn't silently inherit "open".
    if (mine?.starts_at && mine.starts_at > mineAt) {
      await setSlotNextState(purchase.slot_id, 'pending');
      clearCache();
    }
    // Settled. Cleared before the email, so a redelivery cannot send it twice.
    await updatePurchase(purchase.id, { settle_pending: null });
    if (notify && mine?.status === 'paid') {
      const others = await otherSlotsOf(mine);
      // Fire-and-forget: the details link only otherwise exists in the tab they
      // were redirected to, and tabs get closed.
      await sendMail({
        to: email,
        subject: `you're in · slot ${purchase.slot_id} just needs your card details`,
        html: brandShell(
          `<p>Payment received for slot ${esc(purchase.slot_id)}`
          + (mine?.stripe_subscription_id ? ', billed monthly until you cancel' : '')
          + `. One step left: tell us what the card should say.</p>`
          + `<p>${button(detailsLink(purchase), 'finish your card')}</p>`
          + (others.length > 0
            ? `<p>You already have ${esc(slotNames(others))}, so this is one more. If you meant to`
              + ` buy only one, reply to this email before the card goes up.</p>`
            : '')
          + `<p style="color:#6e6e67; font-size:12px;">Name, one line, and your link. We review`
          + ` every placement by hand after that, usually within a few hours. Keep this email;`
          + ` it's the only copy of your link.</p>`
          + recPs('email_sponsor')
        ),
      });
    }
    return purchaseById(purchase.id);
  }

  // Usually somebody else was faster; it can also be the same buyer paying twice.
  const own = rivals.find((r) => holdsSlot(r) && sameBuyer(r, { email }));
  const rivalList = rivals.map((r) => `${r.id} (${r.status})`).join(', ') || 'a purchase that is no longer active';
  await updatePurchase(purchase.id, { settle_pending: SETTLE_REFUND });
  let refundError = null;
  try {
    // Keyed on the purchase: a retry after a lost response can't refund twice.
    // A subscription is stopped as well, or it would bill again next month.
    if (mine?.stripe_subscription_id) {
      await markCancelling(mine);
      await cancelAndRefund(mine, { refundKey: `refund-${purchase.id}`, retry: refundDecided });
    } else if (!refundDecided || !(await alreadyRefunded(session.payment_intent))) {
      await createRefund(session.payment_intent, `refund-${purchase.id}`);
    }
    await updatePurchase(purchase.id, { status: 'refunded_conflict', settle_pending: null }, SETTLING);
    await sendMail(own
      ? {
          to: email,
          subject: `you paid for slot ${purchase.slot_id} twice · one payment refunded`,
          html: brandShell(
            `<p>You already have slot ${esc(purchase.slot_id)}. A second payment for it came in, so that`
            + ` one has been refunded in full${mine?.stripe_subscription_id ? ' and its subscription stopped' : ''}.`
            + ` It's back on your card in 5–10 days.</p>`
            + (own.status === 'paid'
              ? `<p>Nothing else to buy. One step left: tell us what the card should say.</p>`
                + `<p>${button(detailsLink(own), 'finish your card')}</p>`
              : '<p>Nothing else to buy, and nothing to do.</p>')
          ),
        }
      : {
          to: email,
          subject: 'your sponsor slot was taken first · refunded',
          html: brandShell(
            `<p>Slot ${esc(purchase.slot_id)} was bought by someone else before this payment`
            + ` landed, so your payment has been refunded in full. It's back on your card in`
            + ` 5–10 days.</p>`
            + `<p>Sorry about that. Other slots may still be open:`
            + ` <a href="${esc(siteUrl('/sponsor'))}">${esc(siteUrl('/sponsor'))}</a></p>`
          ),
        });
  } catch (err) {
    refundError = err;
    await updatePurchase(purchase.id, { status: 'reject_failed', settle_pending: null }, SETTLING);
  }

  // Rob hears about every double-booking, not just the ones that fail to refund:
  // two people paid for one slot and he needs to know it happened.
  await alertRob(
    `sponsor slot ${purchase.slot_id} double-booked${refundError ? ' · REFUND FAILED' : ' (auto-refunded)'}`,
    shell(
      `<p>Purchase <code>${esc(purchase.id)}</code> (${esc(email || 'no email')}) paid for slot`
      + ` ${esc(purchase.slot_id)}, which was already held by: ${esc(rivalList)}${own ? ', the same buyer' : ''}.</p>`
      + (refundError
        ? `<p><b>The automatic refund failed:</b> ${esc(refundError?.message || refundError)}</p>`
          + `<p>The slot stays blocked until this is settled. Retry from`
          + ` <a href="${esc(siteUrl('/admin/sponsors'))}">the admin page</a>.</p>`
        : `<p>It was refunded in full automatically and the buyer has been told. Nothing to do.</p>`)
    )
  );
  clearCache();
  return purchaseById(purchase.id);
}

export async function POST({ request }) {
  // Raw bytes, never readBody: parsing first would change what we hash.
  const raw = await request.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!verifyStripeSignature(raw, request.headers.get('stripe-signature'), secret)) {
    // Parsed only to name the event in the log — the payload stays untrusted.
    let id = 'none';
    try {
      id = JSON.parse(raw)?.id || 'none';
    } catch {}
    console.error(
      `sponsor webhook rejected: bad signature (event ${id}, secret ${secret ? 'set' : 'MISSING'})`
    );
    return json({ error: 'bad signature' }, 400);
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: 'bad request' }, 400);
  }

  const object = event?.data?.object;
  try {
    if (event.type === 'checkout.session.completed' && object.payment_status !== 'paid' && isCardCheckout(object)) {
      await reportUnsettledCheckout(object, { what: 'sponsor', adminUrl: siteUrl('/admin/sponsors') });
    } else if (event.type === 'checkout.session.completed') {
      // Hand-issued link sessions have no purchase to promote; they get a row
      // of their own instead (one-off links), or wait to be attached to a slot
      // (subscription links). Everything else takes the normal path.
      if (!(await reconcileLinkSession(object)) && !(await handleManualSubscriptionSession(object))) {
        await promoteFromSession(object, { notify: true });
      }
    } else if (event.type === 'invoice.paid') {
      await handleInvoicePaid(object, { promote: promoteFromSession });
    } else if (event.type === 'invoice.payment_failed') {
      await handleInvoiceFailed(object);
    } else if (event.type === 'customer.subscription.updated') {
      await applySubscriptionUpdate(object);
    } else if (event.type === 'customer.subscription.deleted') {
      await handleSubscriptionDeleted(object);
    } else if (event.type === 'checkout.session.expired') {
      const purchase = object?.metadata?.purchase_id
        ? await purchaseById(object.metadata.purchase_id)
        : await purchaseBySession(object?.id);
      if (purchase) {
        await updatePurchase(purchase.id, { status: 'expired_hold' }, ['hold']);
        clearCache();
      }
    }
  } catch (err) {
    /* A verified event we failed to handle (a database blip, a Stripe call
       timing out) must come back: answer 500 so Stripe redelivers it, which
       is safe because every handler is idempotent. Rob hears about it, at most
       once per event every six hours while Stripe keeps retrying. */
    console.error(`sponsor webhook ${event.type} ${event.id} failed: ${err?.message || err}`);
    let tell = true;
    try {
      tell = await rateLimit(`sponsor-webhook-fail:${event.id}`, 1, 6 * 60 * 60 * 1000);
    } catch {}
    if (tell) {
      await alertRob(
        `sponsor webhook FAILED · ${event.type}`,
        shell(
          `<p>Stripe event <code>${esc(event.id)}</code> (${esc(event.type)}) failed: ${esc(err?.message || err)}.</p>`
          + '<p>Stripe will redeliver it for up to three days. If this repeats, check the logs and'
          + ` <a href="${esc(siteUrl('/admin/sponsors'))}">the admin page</a>.</p>`
        )
      ).catch(() => {});
    }
    return json({ error: 'handler failed' }, 500);
  }

  return json({ ok: true });
}
