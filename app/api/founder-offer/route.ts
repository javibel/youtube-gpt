import { founderSeatsLeft } from '@/lib/founder-offer';
import { currencyForCountry, founderPriceLabel } from '@/lib/pricing';
import { CREATOR_REFERRALS_ENABLED } from '@/lib/features';

export async function GET(request: Request) {
  const seatsLeft = await founderSeatsLeft();
  const active = seatsLeft > 0;
  const params = new URL(request.url).searchParams;
  const lang = params.get('lang');
  const currency = currencyForCountry(request.headers.get('x-vercel-ip-country'));
  const display = active && (lang === 'es' || lang === 'en')
    ? { monthlyLabel: founderPriceLabel('monthly', currency, lang) }
    : {};
  // The Stripe count is cached server-side. The optional label varies by country.
  const referrals = params.get('creator_referrals') === '1' ? { creatorReferralsEnabled: CREATOR_REFERRALS_ENABLED } : {};
  return Response.json({ seatsLeft, active, ...display, ...referrals }, { headers: { 'Cache-Control': 'no-store' } });
}
