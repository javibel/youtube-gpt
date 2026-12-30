import { t } from '@/lib/i18n';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { PAYMENTS_OPEN } from '@/lib/payments';
import { stripe } from '@/lib/stripe';
import { FOUNDER_PRICES, PRICES, formatPrice, founderPriceLabel, type Currency } from '@/lib/pricing';
import { FOUNDER_COUPON_ID, founderSeatsLeft, getProPriceId } from '@/lib/founder-offer';
import type Stripe from 'stripe';
import { checkoutURL, isValueOfferMoment, type ValueOfferMoment, type CheckoutPlan, VALUE_OFFER_CAMPAIGN } from '@/lib/checkout-contract';
import type { Prisma } from '@prisma/client';

export { checkoutURL };

function getPriceId(plan: CheckoutPlan): string | null {
  switch (plan) {
    case 'monthly':
    case 'yearly': return getProPriceId(plan);
    case 'business_monthly': return process.env.STRIPE_BUSINESS_PRICE_ID?.trim() || null;
    case 'business_yearly': return process.env.STRIPE_BUSINESS_YEARLY_PRICE_ID?.trim() || null;
  }
}

// Importe del plan en la moneda que se va a cobrar. Los dígitos son idénticos entre
// EUR y USD (currency_options en Stripe), solo cambia el símbolo.
function planAmount(plan: CheckoutPlan): number {
  switch (plan) {
    case 'monthly': return PRICES.pro.monthly.eur;
    case 'yearly': return PRICES.pro.yearly.eur;
    case 'business_monthly': return PRICES.business.monthly.eur;
    case 'business_yearly': return PRICES.business.yearly.eur;
  }
}

function getPlanDescription(plan: CheckoutPlan, isEn: boolean, currency: Currency): string {
  const p = formatPrice(planAmount(plan), currency, isEn ? 'en' : 'es');
  switch (plan) {
    case 'monthly': return isEn ? 'YTubViral.com — Pro Plan (200 gen/mo)' : 'YTubViral.com — Plan Pro (200 generaciones/mes)';
    case 'yearly': return isEn ? `YTubViral.com — Pro Annual Plan (200 gen/mo · ${p}/yr)` : `YTubViral.com — Plan Pro Anual (200 generaciones/mes · ${p}/año)`;
    case 'business_monthly': return isEn ? `YTubViral.com — Business Plan (Unlimited · ${p}/mo)` : `YTubViral.com — Plan Business (Ilimitado · ${p}/mes)`;
    case 'business_yearly': return isEn ? `YTubViral.com — Business Annual Plan (Unlimited · ${p}/yr)` : `YTubViral.com — Plan Business Anual (Ilimitado · ${p}/año)`;
  }
}

function getSubmitMessage(plan: CheckoutPlan, isEn: boolean, currency: Currency): string {
  const p = formatPrice(planAmount(plan), currency, isEn ? 'en' : 'es');
  if (plan === 'business_monthly' || plan === 'business_yearly') {
    const yearly = plan === 'business_yearly';
    return yearly
      ? (isEn ? `Annual plan — ${p}/yr. Your Business access activates instantly. It renews every year until you cancel; we email you at least 15 days before.` : `Plan anual — ${p}/año. Tu acceso Business se activa al instante. Se renueva cada año hasta que canceles; te avisamos por correo al menos 15 días antes.`)
      : (isEn ? 'Your YTubViral.com Business subscription activates instantly. It renews every month until you cancel. Cancel anytime.' : 'Tu suscripción a YTubViral.com Business se activa al instante. Se renueva cada mes hasta que canceles. Puedes cancelar en cualquier momento.');
  }
  const yearly = plan === 'yearly';

  return yearly
    ? (isEn ? `Annual plan — ${p}/yr. Your Pro access activates instantly. It renews every year until you cancel; we email you at least 15 days before.` : `Plan anual — ${p}/año. Tu acceso Pro se activa al instante. Se renueva cada año hasta que canceles; te avisamos por correo al menos 15 días antes.`)
    : (isEn ? 'Your YTubViral.com Pro subscription activates instantly. It renews every month until you cancel. Cancel anytime.' : 'Tu suscripción a YTubViral.com Pro se activa al instante. Se renueva cada mes hasta que canceles. Puedes cancelar en cualquier momento.');
}

function getFounderSubmitMessage(plan: 'monthly' | 'yearly', lang: 'es' | 'en', currency: Currency) {
  const price = founderPriceLabel(plan, currency, lang);
  const terms = lang === 'en' ? ' while you keep your subscription.' : ' mientras mantengas la suscripción.';
  return price + terms;
}


export const validCheckoutKey = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,128}$/.test(v);
export function validCheckoutInput(v: unknown): v is {
  plan: CheckoutPlan; lang: 'es' | 'en'; campaign?: typeof VALUE_OFFER_CAMPAIGN; moment?: ValueOfferMoment;
} {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  const campaign = Object.hasOwn(r, 'campaign') && r.campaign === VALUE_OFFER_CAMPAIGN;
  const expectedKeys = campaign ? (Object.hasOwn(r, 'moment') && isValueOfferMoment(r.moment) ? 4 : 3) : 2;
  return Object.keys(r).length === expectedKeys && Object.hasOwn(r, 'plan') && Object.hasOwn(r, 'lang')
    && ['monthly', 'yearly', 'business_monthly', 'business_yearly'].includes(r.plan as string)
    && ['es', 'en'].includes(r.lang as string);
}
type Owner = { userId: string; email: string };
type Outcome = { ok: true; userId: string; email: string; key: string; plan: CheckoutPlan; lang: 'es' | 'en'; mode: 'stripe'; url: string }
  | { ok: false; status: number; error: string };
const unconfirmed = (): Outcome => ({ ok: false, status: 503, error: 'checkout_unconfirmed' });
const customerID = (value: unknown): value is string => typeof value === 'string' && /^cus_[A-Za-z0-9_-]{1,128}$/.test(value);
const sessionID = (value: unknown): value is string => typeof value === 'string' && /^cs_(live|test)_[A-Za-z0-9_]{1,128}$/.test(value);
const paid = (sub: { plan: string; status: string; stripeCustomerId?: string | null; currentPeriodEnd?: Date | null } | null | undefined) =>
  !!sub && ['pro', 'business'].includes(sub.plan) && ['active', 'trialing'].includes(sub.status)
  && (sub.stripeCustomerId !== 'manual_admin' || (sub.currentPeriodEnd?.getTime() ?? 0) > Date.now());
const minutes = 60_000;
const recentPending = (row: { state: string; createdAt?: Date } | null) =>
  row?.state === 'pending' && (!row.createdAt || Date.now() - row.createdAt.getTime() <= 2 * minutes);
const providerStillSubscribed = (status: Stripe.Subscription.Status) => !['canceled', 'incomplete_expired'].includes(status);

async function retirePrior(prior: { id: string; state: string; createdAt: Date; stripeCustomerId: string | null; stripeSessionId: string | null }, check: () => void) {
  const age = Date.now() - prior.createdAt?.getTime();
  if (!(age > (prior.state === 'complete' ? 31 : 2) * minutes)) return false;
  // Legacy attempts have no provider reference and used Stripe's default 24h expiry.
  if (!customerID(prior.stripeCustomerId)) return age > 24 * 60 * minutes + minutes;
  const customer = prior.stripeCustomerId;
  let previous: Stripe.Checkout.Session | undefined;
  if (sessionID(prior.stripeSessionId)) {
    previous = await stripe.checkout.sessions.retrieve(prior.stripeSessionId);
  } else {
    // At this age the original can no longer dispatch a create within its deadline.
    // Look up a possible Stripe effect before replacing an uncertain admission.
    const listed = await stripe.checkout.sessions.list({ customer, created: { gte: Math.floor(prior.createdAt.getTime() / 1000) - 60 }, limit: 100 });
    check();
    if (listed.has_more) return false;
    const matches = listed.data.filter(session => session.metadata?.checkoutAttemptId === prior.id);
    if (matches.length > 1) return false;
    previous = matches[0];
  }
  check();
  if (!previous) return true;
  if (!sessionID(previous.id) || previous.metadata?.checkoutAttemptId !== prior.id || previous.customer !== customer) return false;
  if (previous.status === 'expired') return true;
  if (previous.status === 'open') {
    const expired = await stripe.checkout.sessions.expire(previous.id);
    check();
    return expired.id === previous.id && expired.status === 'expired';
  }
  if (previous.status === 'complete' && typeof previous.subscription === 'string') {
    const subscription = await stripe.subscriptions.retrieve(previous.subscription);
    check();
    return subscription.id === previous.subscription && !providerStillSubscribed(subscription.status);
  }
  return false;
}

export async function checkoutOriginal(owner: Owner, input: unknown, key: string, currency: Currency, check: () => void): Promise<Outcome> {
  try {
    check();
    if (!validCheckoutInput(input) || !validCheckoutKey(key) || !validCheckoutKey(owner.userId)
      || typeof owner.email !== 'string' || !owner.email || owner.email.length > 320 || !['eur', 'usd'].includes(currency))
      return { ok: false, status: 400, error: 'invalid_input' };
    const own = Object.freeze({ userId: owner.userId, email: owner.email });
    const { plan, lang } = input, priceId = getPriceId(plan), isEn = lang === 'en';
    if (!priceId || !/^price_[A-Za-z0-9_-]{1,128}$/.test(priceId)) return { ok: false, status: 500, error: 'checkout_price_unavailable' };
    const captured = Object.freeze({ id: randomUUID(), ...own, key, plan, lang, currency, priceId,
      ...(input.campaign ? { campaign: input.campaign } : {}),
      ...(input.moment ? { moment: input.moment } : {}) });
    const user = await prisma.user.findUnique({ where: { id: own.userId }, include: { subscription: true } });
    check();
    if (!user || user.id !== own.userId || user.email !== own.email) return { ok: false, status: 401, error: 'Unauthorized' };
    const alreadySubscribed = (): Outcome => ({ ok: false, status: 409, error: 'already_subscribed' });
    if (paid(user.subscription)) return alreadySubscribed();
    // Without payments, the only session allowed is the first no-card trial.
    if (!PAYMENTS_OPEN && (plan.startsWith('business') || user.subscription?.stripePriceId))
      return { ok: false, status: 423, error: 'payments_closed' };
    const founderPlan = (plan === 'monthly' || plan === 'yearly') && await founderSeatsLeft() > 0 ? plan : null;
    check();
    const selection = Object.freeze({ name: user.name, subscriptionId: user.subscription?.id ?? null,
      customerId: user.subscription?.stripeCustomerId ?? null, previousPrice: user.subscription?.stripePriceId ?? null });
    const lock = async (tx: Prisma.TransactionClient) => {
      check();
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; email: string }>>('SELECT id,email FROM users WHERE id=$1 FOR UPDATE', own.userId);
      check();
      if (rows.length !== 1 || rows[0].id !== own.userId || rows[0].email !== own.email) throw Error('Checkout unconfirmed');
      await tx.$queryRawUnsafe('SELECT id FROM subscriptions WHERE "userId"=$1 FOR UPDATE', own.userId);
      check();
      const latest = await tx.user.findUnique({ where: { id: own.userId }, include: { subscription: true } });
      check();
      if (paid(latest?.subscription)) throw Error('Checkout subscription active');
      if (!latest || latest.id !== own.userId || latest.email !== own.email || latest.name !== selection.name
        || (latest.subscription?.id ?? null) !== selection.subscriptionId
        || (latest.subscription?.stripeCustomerId ?? null) !== selection.customerId
        || (latest.subscription?.stripePriceId ?? null) !== selection.previousPrice) throw Error('Checkout unconfirmed');
    };
    const matches = (r: Record<string, unknown> | null) => !!r && r.state === 'pending'
      && Object.entries(captured).every(([k,v]) => r[k] === v);
    const admission = await prisma.$transaction(async tx => {
      await lock(tx);
      const sync = await tx.subscriptionSyncAttempt.findUnique({ where: { userId: own.userId } });
      check(); if (recentPending(sync)) return null;
      const downgrade = await tx.subscriptionDowngradeAttempt.findUnique({ where: { userId: own.userId } });
      check(); if (recentPending(downgrade)) return null;
      const cancellation = await tx.subscriptionCancellationAttempt.findUnique({ where: { userId: own.userId } });
      check(); if (recentPending(cancellation)) return null;
      const prior = await tx.checkoutAttempt.findUnique({ where: { userId: own.userId } });
      check();
      if (prior && !(await retirePrior(prior, check))) return null;
      let customerId = prior?.stripeCustomerId ?? selection.customerId;
      if (customerID(customerId)) {
        const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
        check();
        if (subscriptions.has_more || subscriptions.data.some(s => providerStillSubscribed(s.status))) return null;
      } else {
        const customer = await stripe.customers.create(
          { email: own.email, name: selection.name ?? undefined, metadata: { userId: own.userId } },
          { idempotencyKey: 'ytv-checkout-customer:' + own.userId },
        );
        check();
        if (!customerID(customer.id)) throw Error('Checkout customer unconfirmed');
        customerId = customer.id;
      }
      if (prior) await tx.checkoutAttempt.delete({ where: { userId: own.userId } });
      check();
      const row = await tx.checkoutAttempt.create({ data: { ...captured, state: 'pending', stripeCustomerId: customerId } });
      check(); return row;
    }, { maxWait: 10_000, timeout: 15_000 });
    check(); if (!matches(admission)) return unconfirmed();
    // Only this live invocation enters the effect transaction. A lost admission
    // acknowledgement ends here; a later SQL read never resumes the provider.
    const url = await prisma.$transaction(async tx => {
      await lock(tx);
      const row = await tx.checkoutAttempt.findUnique({ where: { userId: own.userId } });
      check(); if (!matches(row)) throw Error('Checkout unconfirmed');
      const customerId = row?.stripeCustomerId;
      if (!customerID(customerId)) throw Error('Checkout customer unconfirmed');
      const tierPlan = plan.startsWith('business') ? 'business' : 'pro';
      const locale = user.lang && !['es', 'en'].includes(user.lang) ? user.lang : lang;
      const trialEligible = (plan === 'monthly' || plan === 'yearly') && !selection.previousPrice;
      check();
      const session = await stripe.checkout.sessions.create({
        customer: customerId, expires_at: Math.ceil(Date.now() / 1000) + 1800 + 5, line_items: [{ price: priceId, quantity: 1 }], mode: 'subscription',
        currency, locale: lang,
        ...(founderPlan ? { discounts: [{ coupon: FOUNDER_COUPON_ID }] } : { allow_promotion_codes: true }),
        success_url: 'https://ytubviral.com/stripe/success', cancel_url: 'https://ytubviral.com/dashboard', metadata: { userId: own.userId, checkoutAttemptId: captured.id },
        subscription_data: { description: getPlanDescription(plan, isEn, currency), metadata: { userId: own.userId, service: 'YTubViral.com', plan: tierPlan },
          ...(trialEligible ? { trial_period_days: 7, trial_settings: { end_behavior: { missing_payment_method: 'cancel' as const } } } : {}) },
        ...(trialEligible ? { payment_method_collection: 'if_required' as const } : {}),
        custom_text: { submit: { message: trialEligible && !PAYMENTS_OPEN ? t(locale, 'tryPro') + ' · ' + t(locale, 'trialFreeEnd') : trialEligible
          ? [t(locale, 'tryPro'), t(locale, 'noCharge'),
            founderPlan && (locale === 'es' || locale === 'en') ? getFounderSubmitMessage(founderPlan, locale, currency)
              : (founderPlan ? t(locale, 'founderPrice') + ' ' : '') +
                formatPrice(founderPlan ? FOUNDER_PRICES[founderPlan] : planAmount(plan), currency, lang)
                + '/' + t(locale, plan === 'monthly' ? 'monthly' : 'yearly')].join(' · ')
          : founderPlan
          ? getFounderSubmitMessage(founderPlan, lang, currency)
          : getSubmitMessage(plan, isEn, currency) } },
      }, { idempotencyKey: 'ytv-checkout-session:' + captured.id });
      check(); if (!session || !sessionID(session.id) || session.status !== 'open' || !checkoutURL(session.url)) throw Error('Checkout unconfirmed');
      // Provider effects cannot be rolled back with SQL. An ambiguous provider,
      // marker or transaction acknowledgement keeps denial; never issue again.
      const marked = await tx.checkoutAttempt.updateMany({ where: { ...captured, state: 'pending' }, data: { state: 'complete', stripeSessionId: session.id } });
      if (marked.count !== 1) throw Error('Checkout unconfirmed');
      return session.url;
    }, { maxWait: 10_000, timeout: 55_000 });
    check();
    return Object.freeze({ ok: true, ...own, key, plan, lang, mode: 'stripe', url });
  } catch { return unconfirmed(); }
}
