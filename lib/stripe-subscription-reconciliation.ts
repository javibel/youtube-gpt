import type Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { checkoutEventProjection, WebhookInputError } from '@/lib/stripe-webhook-contract';

const invalid = () => new WebhookInputError(400, 'Datos de suscripción inconsistentes');
const unconfirmed = () => new WebhookInputError(503, 'Suscripción pendiente de conciliación');
const priceCatalog = () => [
  { id: process.env.STRIPE_PRO_PRICE_ID?.trim(), plan: 'pro', interval: 'month' },
  { id: process.env.STRIPE_PRO_YEARLY_PRICE_ID?.trim(), plan: 'pro', interval: 'year' },
  { id: process.env.STRIPE_BUSINESS_PRICE_ID?.trim(), plan: 'business', interval: 'month' },
  { id: process.env.STRIPE_BUSINESS_YEARLY_PRICE_ID?.trim(), plan: 'business', interval: 'year' },
];

export function stripeCustomerRef(value: string | Stripe.Customer | Stripe.DeletedCustomer | null): string | null {
  if (typeof value === 'object' && value?.deleted === true) return null;
  const id = typeof value === 'string' ? value : value?.id;
  return id && /^cus_[A-Za-z0-9_-]{1,128}$/.test(id) ? id : null;
}

export async function reconcileStripeSubscription(event: Stripe.Event, check: () => void) {
  const checkout = checkoutEventProjection(event);
  const eventSub = event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted'
    ? event.data.object : null;
  if (!checkout && !eventSub) return;
  const subscriptionId = checkout?.subscriptionId ?? eventSub?.id;
  const customerId = checkout?.customerId ?? stripeCustomerRef(eventSub?.customer ?? null);
  if (!subscriptionId || !/^sub_[A-Za-z0-9_]{1,128}$/.test(subscriptionId) || !customerId) throw invalid();

  // Existing customer links recover older subscriptions. For the first payment
  // the checkout attempt pins the customer independently of webhook metadata.
  const linked = await prisma.subscription.findMany({ where: { stripeCustomerId: customerId }, select: { userId: true }, take: 2 });
  check();
  if (linked.length > 1) throw unconfirmed();
  const userId = linked[0]?.userId ?? checkout?.userId ?? eventSub?.metadata?.userId;
  if (!userId || !/^[A-Za-z0-9_-]{1,128}$/.test(userId)) return;
  if (checkout && checkout.userId !== userId) throw invalid();

  await prisma.$transaction(async tx => {
    check();
    const [owner] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
    check();
    if (!owner) return;
    const existing = await tx.subscription.findUnique({ where: { userId } });
    const attempt = await tx.checkoutAttempt.findUnique({ where: { userId } });
    check();
    const bound = existing?.stripeCustomerId === customerId;
    const expected = attempt?.stripeCustomerId === customerId
      && (!checkout || (checkout.attemptId === attempt.id && (!attempt.stripeSessionId || attempt.stripeSessionId === checkout.sessionId)));
    if (!bound && !expected) {
      if (checkout) throw unconfirmed();
      return;
    }
    // Read the current object while holding the same account lock as Checkout.
    // Redelivery or an older snapshot cannot restore a previous Stripe status.
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    check();
    if (sub.object !== 'subscription' || sub.id !== subscriptionId || stripeCustomerRef(sub.customer) !== customerId
      || (sub.metadata?.userId && sub.metadata.userId !== userId) || typeof sub.cancel_at_period_end !== 'boolean') throw invalid();

    const statuses = ['active', 'trialing', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused'];
    if (!statuses.includes(sub.status)) throw invalid();
    const active = sub.status === 'active' || sub.status === 'trialing';
    // A delayed completion may first be reconciled after the trial has expired.
    const expiredCheckout = checkout && expected && sub.status === 'canceled' && sub.trial_start;
    if (!bound && ((!active && !expiredCheckout) || sub.metadata?.userId !== userId || sub.metadata.service !== 'YTubViral.com')) {
      if (checkout && active) throw invalid();
      return;
    }
    if (existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== subscriptionId) {
      // Only a new checkout may replace a previously ended subscription.
      if (!checkout || !expected || ['active', 'trialing'].includes(existing.status)) return;
    }

    const item = sub.items?.data[0] as (Stripe.SubscriptionItem & {
      current_period_start?: number;
      current_period_end?: number;
    }) | undefined;
    const matches = priceCatalog().filter(price => price.id && price.id === item?.price?.id);
    if (!item || sub.items.data.length !== 1 || sub.items.has_more || matches.length !== 1
      || !['eur', 'usd'].includes(sub.currency) || item.price.recurring?.interval !== matches[0].interval) throw unconfirmed();
    const start = sub.current_period_start ?? item.current_period_start ?? sub.trial_start;
    const end = (sub.status === 'trialing' ? sub.trial_end : null) ?? sub.current_period_end ?? item.current_period_end
      ?? (sub.status === 'canceled' ? sub.trial_end : null);
    if (start == null || end == null || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) throw unconfirmed();
    const data = {
      stripeCustomerId: customerId, stripeSubscriptionId: sub.id, stripePriceId: item.price.id,
      plan: matches[0].plan, status: sub.status, cancelAtPeriodEnd: sub.cancel_at_period_end,
      currentPeriodStart: new Date(start * 1000), currentPeriodEnd: new Date(end * 1000),
    };
    check();
    await tx.subscription.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    if (data.plan === 'pro' && sub.trial_start && process.env.MONETIZATION_FUNNEL_ENABLED !== '0') {
      await tx.extensionEvent.createMany({ skipDuplicates: true, data: [{
        id: 'funnel:trial_started:' + sub.id, userId, action: 'funnel:trial_started:stripe:checkout',
        createdAt: new Date(sub.trial_start * 1000),
      }] });
    }
    if (sub.status === 'canceled' && sub.trial_start && data.plan === 'pro' && expected && (checkout ||
      (existing?.stripeSubscriptionId === sub.id && existing.status !== 'canceled' && attempt.state === 'complete'))) {
      await tx.checkoutAttempt.deleteMany({ where: { userId, id: attempt.id } });
    } else if (checkout && expected) {
      await tx.checkoutAttempt.updateMany({
        where: { userId, id: attempt.id }, data: { state: 'complete', stripeSessionId: checkout.sessionId },
      });
    }
    if (expected && active && existing?.stripeSubscriptionId !== sub.id) {
      // Old local command receipts belong to an earlier billing relationship.
      await tx.subscriptionCancellationAttempt.deleteMany({ where: { userId } });
      await tx.subscriptionDowngradeAttempt.deleteMany({ where: { userId } });
      await tx.subscriptionSyncAttempt.deleteMany({ where: { userId } });
    }
    check();
  }, { maxWait: 5_000, timeout: 20_000 });
}
