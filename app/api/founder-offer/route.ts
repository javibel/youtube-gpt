import { founderSeatsLeft } from '@/lib/founder-offer';
import { currencyForCountry, founderPriceLabel, formatPrice, PRICES, FOUNDER_PRICES } from '@/lib/pricing';
import { isLang } from '@/lib/language';
import { t } from '@/lib/i18n';
import { CREATOR_REFERRALS_ENABLED } from '@/lib/features';

export async function GET(request: Request) {
  const seatsLeft = await founderSeatsLeft();
  const active = seatsLeft > 0;
  const params = new URL(request.url).searchParams;
  const lang = params.get('lang');
  const currency = currencyForCountry(request.headers.get('x-vercel-ip-country'));
  const display = active && isLang(lang)
    ? { monthlyLabel: lang === 'en' || lang === 'es' ? founderPriceLabel('monthly', currency, lang)
      : `${t(lang, 'founderPrice')} · ${t(lang, 'founderRate', { price: formatPrice(FOUNDER_PRICES.monthly, currency, 'en') })}` }
    : {};
  // The Stripe count is cached server-side. The optional label varies by country.
  const referrals = params.get('creator_referrals') === '1' ? { creatorReferralsEnabled: CREATOR_REFERRALS_ENABLED } : {};
  return Response.json({ seatsLeft, active, ...display, ...referrals,
    ...(params.get('terms') === '1' ? { regularPrice: formatPrice(PRICES.pro.monthly[currency], currency, lang === 'es' ? 'es' : 'en') } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
}
