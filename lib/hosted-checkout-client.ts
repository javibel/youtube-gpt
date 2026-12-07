import { checkoutURL, type CheckoutPlan } from '@/lib/checkout-contract';

export async function requestHostedCheckout(plan: CheckoutPlan, lang: 'es' | 'en'): Promise<string> {
  const key = crypto.randomUUID();
  const response = await fetch('/api/stripe/checkout', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ plan, lang }),
  });
  if (!response.ok) throw Error(response.status === 409 ? 'already_subscribed' : 'checkout_unconfirmed');
  const receipt = await response.json();
  if (receipt?.key !== key || receipt.plan !== plan || receipt.lang !== lang
    || receipt.mode !== 'stripe' || !checkoutURL(receipt.url)) throw Error('checkout_unconfirmed');
  return receipt.url;
}

export function hostedCheckoutError(error: unknown, lang: 'es' | 'en') {
  if (error instanceof Error && error.message === 'already_subscribed')
    return lang === 'en' ? 'You already have an active plan.' : 'Ya tienes un plan activo.';
  return lang === 'en' ? 'Could not open Stripe Checkout. Please try again in a few minutes.'
    : 'No se pudo abrir el pago en Stripe. Int?ntalo de nuevo en unos minutos.';
}
