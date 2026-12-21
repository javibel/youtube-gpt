import type Stripe from 'stripe';
import { funnelEnabled } from '@/lib/monetization-funnel';
import { prisma } from '@/lib/prisma';

function stripeRef(value: string | { id: string } | null, pattern: RegExp) {
  const id = typeof value === 'string' ? value : value?.id;
  return id && pattern.test(id) ? id : null;
}

/** Called only after verification of the signed webhook body. */
export async function recordPaidInvoice(event: Stripe.InvoicePaymentSucceededEvent, check: () => void) {
  if (!funnelEnabled()) return;
  const invoice = event.data.object;
  const id = stripeRef(invoice.id, /^in_[A-Za-z0-9_]{1,125}$/);
  const customer = stripeRef(invoice.customer, /^cus_[A-Za-z0-9_]{1,124}$/);
  const subscription = stripeRef(invoice.subscription, /^sub_[A-Za-z0-9_]{1,124}$/);
  const paidAt = invoice.status_transitions?.paid_at ?? event.created;
  if (invoice.object !== 'invoice' || !id || !customer || !subscription || invoice.status !== 'paid' || invoice.paid !== true
    || !Number.isSafeInteger(invoice.amount_paid) || invoice.amount_paid <= 0
    || !Number.isSafeInteger(paidAt) || paidAt <= 0 || paidAt > 253402300799) return;
  check();
  // The invoice can arrive before subscription reconciliation. A checkout
  // attempt already pins the local owner to the Stripe customer in that case.
  await prisma.$executeRawUnsafe(
    `WITH linked AS (
       SELECT "userId" FROM subscriptions
       WHERE "stripeSubscriptionId" = $1 AND "stripeCustomerId" = $2 AND plan IN ('pro', 'business')
     ), owners AS (
       SELECT "userId" FROM linked
       UNION
       SELECT "userId" FROM checkout_attempts
       WHERE "stripeCustomerId" = $2 AND "stripeSessionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM linked)
     )
     INSERT INTO extension_events (id, "userId", action, "createdAt")
     SELECT $3, u.id, 'funnel:payment:stripe:checkout', $4
     FROM owners JOIN users u ON u.id = owners."userId"
     WHERE (SELECT count(*) FROM owners) = 1
     ON CONFLICT (id) DO NOTHING`,
    subscription, customer, `funnel:payment:${id}`, new Date(paidAt * 1000),
  );
  check();
  // Only a positive paid invoice can convert a trial. Renewals share its key.
  await prisma.$executeRawUnsafe(
    `INSERT INTO extension_events (id, "userId", action, "createdAt")
     SELECT $1, e."userId", 'funnel:trial_converted:stripe:checkout', $2
     FROM extension_events e JOIN subscriptions s ON s."userId" = e."userId"
     WHERE e.id = $3 AND s."stripeCustomerId" = $4 AND s."stripeSubscriptionId" = $5
     ON CONFLICT (id) DO NOTHING`,
    'funnel:trial_converted:' + subscription, new Date(paidAt * 1000),
    'funnel:trial_started:' + subscription, customer, subscription,
  );
  check();
}
