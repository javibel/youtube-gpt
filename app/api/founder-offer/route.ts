import { founderSeatsLeft } from '@/lib/founder-offer';
import { currencyForCountry, founderPriceLabel } from '@/lib/pricing';

export async function GET(request: Request) {
  const seatsLeft = await founderSeatsLeft();
  const active = seatsLeft > 0;
  const lang = new URL(request.url).searchParams.get('lang');
  const currency = currencyForCountry(request.headers.get('x-vercel-ip-country'));
  const display = active && (lang === 'es' || lang === 'en')
    ? { monthlyLabel: founderPriceLabel('monthly', currency, lang) }
    : {};
  // The Stripe count is cached server-side. The optional label varies by country.
  return Response.json({ seatsLeft, active, ...display }, { headers: { 'Cache-Control': 'no-store' } });
}
