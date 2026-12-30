import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { canTryPro, getUserPlan } from '@/lib/plans';
import { isValueOfferMoment, isValueOfferCampaign, parseCheckoutPlan, signupForPlan } from '@/lib/checkout-contract';
import { founderSeatsLeft } from '@/lib/founder-offer';
import PricingSection from '@/components/PricingSection';
import PricingComparisonTable from '@/components/PricingComparisonTable';
import PricingFAQ from '@/components/PricingFAQ';
import { PAYMENTS_OPEN } from '@/lib/payments';
import { getServerLang } from '@/lib/server-lang';
import { t } from '@/lib/i18n';
import { localizedMetadata } from '@/lib/i18n/metadata';
import LangToggle from '@/components/LangToggle';
import { LockIcon, UndoIcon, CancelIcon, ShieldCheckIcon } from '@/components/icons';

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata('/pricing', await getServerLang(), 'pricing', 'plansDescription');
}

export default async function PricingPage({ searchParams }: {
  searchParams: Promise<{ checkout?: string; utm_source?: string; utm_campaign?: string; utm_content?: string }>;
}) {
  const [query, session, lang] = await Promise.all([searchParams, auth(), getServerLang()]);
  const checkout = parseCheckoutPlan(query.checkout);
  const valueOffer = isValueOfferCampaign(query.utm_source, query.utm_campaign);
  const user = session?.user as { id?: string; requiresVerification?: boolean } | undefined;
  if (checkout && !user?.id && !valueOffer) redirect(signupForPlan(checkout, lang));
  const [accountPlan, founderSeats, trialEligible] = await Promise.all([
    user?.id ? getUserPlan(user.id) : undefined,
    founderSeatsLeft(),
    user?.id ? canTryPro(user.id) : true,
  ]);
  const autoCheckout = user?.requiresVerification || valueOffer ? null : checkout;

  return (
    <main className="min-h-screen" style={{ background: 'var(--yv-bg-0)' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // SoftwareApplication (no Product): YTubViral es software, no un producto
          // físico. `Product` + `offers` hace que Search Console exija campos de
          // comercio (hasMerchantReturnPolicy, shippingDetails) y lo marque como
          // error en "Fragmentos de productos" (detectado 31/08). El resto del
          // sitio ya usa SoftwareApplication.
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: 'YTubViral',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web',
            description: 'AI-powered YouTube tools: SEO scoring, keyword research, competitor analysis, title generation, and more.',
            url: 'https://ytubviral.com/pricing',
            offers: [
              { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'EUR', availability: 'https://schema.org/InStock', url: 'https://ytubviral.com/signup' },
              ...(PAYMENTS_OPEN ? [{ '@type': 'Offer', name: 'Pro', price: '9.99', priceCurrency: 'EUR', availability: 'https://schema.org/InStock', url: 'https://ytubviral.com/signup' },
              { '@type': 'Offer', name: 'Business', price: '29.99', priceCurrency: 'EUR', availability: 'https://schema.org/InStock', url: 'https://ytubviral.com/signup' }] : []),
            ],
          }),
        }}
      />
      <div className="max-w-6xl mx-auto px-6 pt-8 pb-4 flex justify-between items-center">
        <Link href="/" className="text-zinc-500 text-sm hover:text-white transition">
          ← {t(lang, 'home')}
        </Link>
        <LangToggle />
      </div>
      <PricingSection trialEligible={trialEligible} lang={lang} accountPlan={accountPlan} checkout={autoCheckout} moment={isValueOfferMoment(query.utm_content) ? query.utm_content : undefined} valueOffer={valueOffer}
        founderSeats={!accountPlan || accountPlan === 'free' ? founderSeats : 0} />

      {/* Trust badges */}
      {PAYMENTS_OPEN && <div style={{ background: 'var(--yv-bg-0)' }}>
        <div className="max-w-4xl mx-auto px-6 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          {([
            { Icon: LockIcon, label: 'securePayment' },
            { Icon: UndoIcon, label: 'guarantee' },
            { Icon: CancelIcon, label: 'cancelAnytime' },
            { Icon: ShieldCheckIcon, label: 'gdpr' },
          ] as const).map((b, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <span className="text-zinc-400" aria-hidden><b.Icon size={24} /></span>
              <span className="font-mono-jb text-[13px] tracking-wider uppercase text-zinc-400">
                {t(lang, b.label)}
              </span>
            </div>
          ))}
        </div>
      </div>}

      <PricingComparisonTable lang={lang} />
      <PricingFAQ lang={lang} />
    </main>
  );
}
