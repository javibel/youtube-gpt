import type Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { PAYMENTS_OPEN } from '@/lib/payments';
import { t } from '@/lib/i18n';
import { FOUNDER_COUPON_ID } from '@/lib/founder-offer';
import { FOUNDER_PRICES, formatPrice } from '@/lib/pricing';
import { sendDomainEmailOriginal } from '@/lib/send-email';

export async function notifyTrialEnding(snapshot: Stripe.Subscription, check: () => void) {
  if (!/^sub_[a-zA-Z0-9_]{1,110}$/.test(snapshot.id) || snapshot.status !== 'trialing') return;
  const row = await prisma.subscription.findUnique({
    where: { stripeSubscriptionId: snapshot.id },
    include: { user: { select: { email: true, lang: true } } },
  });
  if (!row || row.status !== 'trialing' || row.plan !== 'pro' || !row.stripeCustomerId) return;
  check();
  const sub = await stripe.subscriptions.retrieve(snapshot.id);
  if (sub.id !== snapshot.id || sub.customer !== row.stripeCustomerId || sub.status !== 'trialing'
    || sub.cancel_at_period_end || sub.cancel_at || !sub.trial_end || sub.trial_end !== snapshot.trial_end
    || sub.trial_end * 1000 <= Date.now() || sub.default_payment_method || sub.default_source) return;
  const customer = await stripe.customers.retrieve(row.stripeCustomerId);
  if (customer.deleted || customer.default_source || customer.invoice_settings.default_payment_method) return;
  const { lang, email } = row.user;
  const date = new Date(sub.trial_end * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const yearly = sub.items.data[0]?.price.recurring?.interval === 'year';
  const founder = sub.discount?.coupon.id === FOUNDER_COUPON_ID;
  const price = PAYMENTS_OPEN && founder && (sub.currency === 'usd' || sub.currency === 'eur')
    ? '<p>' + t(lang, 'founderPrice') + ' ' + formatPrice(FOUNDER_PRICES[yearly ? 'yearly' : 'monthly'],
      sub.currency, lang === 'es' ? 'es' : 'en') + '/' + t(lang, yearly ? 'yearly' : 'monthly') + '</p>' : '';
  const subject = t(lang, 'trialSubject');
  const html = `<p>${subject} · ${date}</p><p>${t(lang, PAYMENTS_OPEN ? 'noCharge' : 'trialFreeEnd')} ${t(lang, 'trialLoss')}</p>${price}
    <p><a href="https://ytubviral.com${PAYMENTS_OPEN ? '/api/stripe/trial-card' : '/pricing#pricing-pro'}">${PAYMENTS_OPEN ? t(lang, 'trialCard') : t(lang, 'notifyPlan', { plan: 'Pro' })}</a></p>`;
  const claim = { userId: row.userId, sequence: 'trial-ending', step: sub.id };
  check();
  // Unique durable claim before dispatch. Never replay an ambiguous provider receipt.
  const result = await prisma.emailLog.createMany({ data: [claim], skipDuplicates: true });
  if (!result.count) return;
  const outcome = await sendDomainEmailOriginal({ to: email, subject, html, idempotencyKey: 'trial-ending-' + sub.id });
  if (outcome === 'provider-accepted') return;
  if (outcome !== 'unconfirmed') await prisma.emailLog.deleteMany({ where: claim });
  throw Error('Trial reminder not confirmed');
}
