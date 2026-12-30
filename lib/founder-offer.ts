import type Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { PAYMENTS_OPEN } from '@/lib/payments';
import { FOUNDER_PERCENT_OFF, FOUNDER_SEAT_LIMIT, PRICES } from '@/lib/pricing';

export const FOUNDER_COUPON_ID = 'ytv-fundador-50';
const COUPON_EXPANSION = ['applies_to'];
const CACHE_MS = 5 * 60_000;

export function getProPriceId(interval: 'monthly' | 'yearly'): string | null {
  const id = interval === 'monthly' ? process.env.STRIPE_PRO_PRICE_ID : process.env.STRIPE_PRO_YEARLY_PRICE_ID;
  return id?.trim() || null;
}

async function getProProduct(interval: 'monthly' | 'yearly', id: string) {
  const price = await stripe.prices.retrieve(id, { expand: ['currency_options'] });
  const product = typeof price.product === 'string' ? price.product : price.product.id;
  const matchesAmount = (currency: 'eur' | 'usd') => {
    const cents = price.currency === currency ? price.unit_amount : price.currency_options?.[currency]?.unit_amount;
    return cents === Math.round(PRICES.pro[interval][currency] * 100);
  };
  if (price.id !== id || !price.active || !/^prod_[A-Za-z0-9_]+$/.test(product) ||
      price.recurring?.interval !== (interval === 'monthly' ? 'month' : 'year') ||
      price.recurring.interval_count !== 1 || !matchesAmount('eur') || !matchesAmount('usd')) {
    throw new Error('Founder price catalog unavailable');
  }
  return product;
}

function stripeCode(error: unknown) {
  return typeof error === 'object' && error && 'code' in error ? error.code : undefined;
}

export async function ensureFounderCoupon(): Promise<Stripe.Coupon> {
  const month = getProPriceId('monthly');
  const year = getProPriceId('yearly');
  if (!month || !year || month === year || ![month, year].every(id => /^price_[A-Za-z0-9_-]{1,128}$/.test(id))) {
    throw new Error('Founder price catalog unavailable');
  }

  const retrieve = () => stripe.coupons.retrieve(FOUNDER_COUPON_ID, { expand: COUPON_EXPANSION });
  const [monthlyProduct, yearlyProduct, existing] = await Promise.all([
    getProProduct('monthly', month),
    getProProduct('yearly', year),
    Promise.resolve().then(retrieve).catch((error: unknown) => {
      if (stripeCode(error) === 'resource_missing') return null;
      throw error;
    }),
  ]);
  const products = [...new Set([monthlyProduct, yearlyProduct])].sort();
  let coupon = existing;
  if (!coupon) {
    try {
      coupon = await stripe.coupons.create({
        id: FOUNDER_COUPON_ID,
        name: 'YTubViral Founder',
        percent_off: FOUNDER_PERCENT_OFF,
        duration: 'forever',
        max_redemptions: FOUNDER_SEAT_LIMIT,
        applies_to: { products },
        expand: COUPON_EXPANSION,
      }, { idempotencyKey: FOUNDER_COUPON_ID });
    } catch (error) {
      if (!['resource_already_exists', 'idempotency_key_in_use'].some(code => stripeCode(error) === code)) throw error;
      coupon = await retrieve();
    }
  }
  const eligible = coupon.applies_to?.products;
  if (coupon.id !== FOUNDER_COUPON_ID || coupon.percent_off !== FOUNDER_PERCENT_OFF ||
      coupon.duration !== 'forever' || coupon.max_redemptions !== FOUNDER_SEAT_LIMIT ||
      coupon.redeem_by !== null || !eligible || eligible.length !== products.length ||
      !products.every(product => eligible.includes(product))) {
    throw new Error('Founder coupon configuration mismatch');
  }
  return coupon;
}

let cache: { seatsLeft: number; expiresAt: number } | undefined;
let refresh: Promise<number> | undefined;

export async function founderSeatsLeft(): Promise<number> {
  if (!PAYMENTS_OPEN) return 0;
  if (cache && cache.expiresAt > Date.now()) return cache.seatsLeft;
  refresh ??= ensureFounderCoupon().then(coupon =>
    coupon.valid && Number.isSafeInteger(coupon.times_redeemed) && coupon.times_redeemed >= 0
      ? Math.max(0, FOUNDER_SEAT_LIMIT - coupon.times_redeemed)
      : 0,
  ).catch(() => 0).then(seatsLeft => {
    cache = { seatsLeft, expiresAt: Date.now() + CACHE_MS };
    return seatsLeft;
  }).finally(() => {
    refresh = undefined;
  });
  return refresh;
}
