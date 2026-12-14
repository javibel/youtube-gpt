export type CheckoutPlan = 'monthly' | 'yearly' | 'business_monthly' | 'business_yearly';

export function parseCheckoutPlan(value: unknown): CheckoutPlan | null {
  switch (value) {
    case 'monthly':
    case 'yearly':
    case 'business_monthly':
    case 'business_yearly':
      return value;
    default:
      return null;
  }
}

import type { Lang } from '@/lib/language';

export const VALUE_OFFER_CAMPAIGN = 'value_moment';

export const VALUE_OFFER_MOMENTS = ['seo_card', 'video_batch', 'daily_ideas', 'popup', 'comparator'] as const;
export type ValueOfferMoment = typeof VALUE_OFFER_MOMENTS[number];

export function isValueOfferMoment(value: unknown): value is ValueOfferMoment {
  return VALUE_OFFER_MOMENTS.some(moment => moment === value);
}

export function isValueOfferCampaign(source: unknown, campaign: unknown) {
  return source === 'extension' && campaign === VALUE_OFFER_CAMPAIGN;
}

export function valueOfferPath(page: '/pricing' | '/login', lang: Lang, moment?: ValueOfferMoment) {
  const campaign = 'utm_source=extension&utm_campaign=' + VALUE_OFFER_CAMPAIGN
    + (isValueOfferMoment(moment) ? '&utm_content=' + moment : '') + '&lang=' + lang;
  return page === '/pricing' ? '/pricing?checkout=monthly&' + campaign + '#pricing-pro' : '/login?' + campaign;
}

export function checkoutPage(plan: CheckoutPlan, lang: Lang) {
  return '/pricing?checkout=' + plan + '&lang=' + lang;
}

export function signupForPlan(plan: CheckoutPlan, lang: Lang) {
  return '/signup?plan=' + plan + '&lang=' + lang;
}

export function checkoutURL(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 8192 || /[\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return value.startsWith('https://checkout.stripe.com/') && url.host === 'checkout.stripe.com'
      && !url.username && !url.password && url.href === value;
  } catch { return false; }
}
