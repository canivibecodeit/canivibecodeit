/* A checkout can complete before its money is there (payment_status "unpaid",
   a slow bank payment) or without any (no_payment_required). The webhooks
   record nothing for it, and may not see the money later, so Rob is told: once per
   checkout, however often Stripe sends the event. */
import { consumeRateLimit, rateLimit } from './db.js';
import { alertRob, esc, shell } from './mail.js';

const ONCE_MS = 365 * 24 * 60 * 60 * 1000;

export async function reportUnsettledCheckout(session, { what, adminUrl }) {
  const key = `unsettled-checkout:${session.id}`;
  if (!(await rateLimit(key, 1, ONCE_MS))) return;
  const unpaid = session.payment_status === 'unpaid';
  const sent = await alertRob(
    `${what} checkout completed ${unpaid ? 'but NOT PAID yet' : 'without a payment'} · ${session.customer_details?.email || session.id}`,
    shell(
      `<p>Session <code>${esc(session.id)}</code> (${esc(session.customer_details?.email || 'no email')},`
      + ` $${((Number(session.amount_total) || 0) / 100).toFixed(2)}) completed with payment status`
      + ` <b>${esc(session.payment_status)}</b>. Nothing was recorded and nothing goes live from it.</p>`
      + (unpaid
        ? '<p>A bank payment can take days. The site may not notice when it arrives: watch this one in Stripe,'
          + ' then set it up or refund it by hand.</p>'
        : '<p>If this was meant to be free, set it up by hand.</p>')
      + `<p><a href="${esc(adminUrl)}">admin</a></p>`
    )
  );
  if (sent) return;
  // Not told after all: let Stripe send the event again.
  await consumeRateLimit(key, ONCE_MS);
  throw new Error(`could not report unsettled checkout ${session.id}`);
}
