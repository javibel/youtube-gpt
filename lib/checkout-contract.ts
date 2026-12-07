export type CheckoutPlan = 'monthly' | 'yearly' | 'business_monthly' | 'business_yearly';

export function checkoutURL(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 8192 || /[\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return value.startsWith('https://checkout.stripe.com/') && url.host === 'checkout.stripe.com'
      && !url.username && !url.password && url.href === value;
  } catch { return false; }
}
