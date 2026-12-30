import Link from 'next/link';
import { legacyLang, type Lang } from '@/lib/language';
import { t as translate } from '@/lib/i18n';
import { StarIcon } from '@/components/icons';
import PriceTag from '@/components/PriceTag';
import type { CSSProperties } from 'react';
import type { PlanType } from '@/lib/plans';
import { type ValueOfferMoment, signupForPlan, valueOfferPath, VALUE_OFFER_CAMPAIGN, type CheckoutPlan } from '@/lib/checkout-contract';
import PricingCheckout from '@/components/PricingCheckout';
import PlanInterestButton from '@/components/PlanInterestButton';
import { PAYMENTS_OPEN } from '@/lib/payments';
import { FOUNDER_PRICES, FOUNDER_SEAT_LIMIT, PRICES } from '@/lib/pricing';

export default function PricingSection({ trialEligible = true, lang, accountPlan, checkout, founderSeats = 0, moment, valueOffer = false }: {
  trialEligible?: boolean; lang: Lang; accountPlan?: PlanType; checkout?: CheckoutPlan | null; founderSeats?: number; moment?: ValueOfferMoment; valueOffer?: boolean;
}) {
  const Check = ({ color = 'text-zinc-500' }: { color?: string }) => (
    <svg className={`shrink-0 mt-0.5 ${color}`} width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}><path d="M5 13l4 4L19 7" /></svg>
  );

  const actionClass = 'btn-offset w-full px-5 py-3 text-sm font-display block text-center';
  const currentLabel = translate(lang, 'currentPlan');
  function action(plan: CheckoutPlan, label: string, className = actionClass, style?: CSSProperties) {
    if (!PAYMENTS_OPEN) {
      if (plan.endsWith('yearly')) return null;
      const tier = plan === 'monthly' ? 'pro' : 'business';
      if (accountPlan === 'business') return tier === 'business' ? <p className="text-sm text-center font-display">{currentLabel}</p> : null;
      if (tier === 'business' && !accountPlan) return <Link href={signupForPlan(plan, lang)} className={className} style={style}>
        {translate(lang, 'notifyPlan', { plan: 'Business' })}</Link>;
      if (accountPlan && !(tier === 'pro' && accountPlan === 'free' && trialEligible)) return <>
        {accountPlan === tier && <p className="mb-3 text-sm text-center font-display">{currentLabel}</p>}
        <PlanInterestButton plan={tier} locale={lang} className={className} style={style} />
      </>;
    }
    if (!accountPlan) return <Link href={valueOffer ? valueOfferPath('/login', lang, moment) : signupForPlan(plan, lang)}
      className={className} style={style}>{label}</Link>;
    if (accountPlan === 'free') return <PricingCheckout plan={plan} lang={legacyLang(lang)} locale={lang} auto={checkout === plan}
      moment={valueOffer ? moment : undefined} campaign={valueOffer ? VALUE_OFFER_CAMPAIGN : undefined} className={className} style={style}>{label}</PricingCheckout>;
    const matches = plan.startsWith('business') ? accountPlan === 'business' : accountPlan === 'pro';
    return matches && !plan.endsWith('yearly') ? <p className="text-sm text-center font-display">{currentLabel}</p> : null;
  }

  const freeFeatures = [
    translate(lang, 'freeGen'),
    '5 · ' + translate(lang, 'contentTypes'),
    translate(lang, 'historyDays', { count: 30 }),
    translate(lang, 'trackedChannels', { count: 1 }),
    translate(lang, 'freeDays'),
    translate(lang, 'noCard'),
  ];
  const proFeatures = [
    translate(lang, 'proGen'),
    translate(lang, 'allTypes'),
    translate(lang, 'coachMessages', { count: 50 }),
    translate(lang, 'keywords') + ' + ' + translate(lang, 'outliers'),
    translate(lang, 'trackedChannels', { count: 5 }) + ' + ' + translate(lang, 'analytics'),
    translate(lang, 'abTests', { count: 3 }),
    translate(lang, 'revenue'),
    translate(lang, 'calendar') + ' · ' + translate(lang, 'thumbnail'),
    translate(lang, 'retention') + ' · ' + translate(lang, 'subscribers') + ' · ' + translate(lang, 'predictor'),
    translate(lang, 'unlimitedDays'),
    translate(lang, 'support'),
  ];
  const businessFeatures = [
    translate(lang, 'unlimitedGen'),
    translate(lang, 'aiCoach') + ' · ' + translate(lang, 'unlimited'),
    translate(lang, 'predictor') + ' · ' + translate(lang, 'audit') + ' · ' + translate(lang, 'unlimited'),
    translate(lang, 'trackedChannels', { count: 20 }),
    translate(lang, 'abTests', { count: 10 }),
    translate(lang, 'revenue') + ' + ' + translate(lang, 'analytics'),
    translate(lang, 'trends') + ' · ' + translate(lang, 'countries', { count: 12 }),
    translate(lang, 'team') + ' · 5',
    translate(lang, 'bulkAmount', { count: 10 }),
    translate(lang, 'includesPro'),
  ];

  return (
    <section id="pricing" className="relative overflow-hidden" style={{ background: 'var(--yv-bg-0)' }}>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 100%,rgba(232,77,91,0.10),transparent 60%)' }} />
      <div className="relative max-w-6xl mx-auto px-6 py-24">
        <div className="text-center mb-14">
          <h2 className="font-display font-bold text-4xl md:text-6xl leading-[0.95]">
            {translate(lang, 'plansTitle')}
          </h2>
          <p className="text-zinc-400 text-lg mt-4 max-w-xl mx-auto">
            {translate(lang, PAYMENTS_OPEN ? 'plansDescription' : 'paymentsSoon')}
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-3">
          {/* Free */}
          <div className="yv-glass p-8">
            <p className="font-mono-jb text-[13px] tracking-wider uppercase text-zinc-500 mb-4">
              {translate(lang, 'free')}
            </p>
            <div className="flex items-baseline gap-1 mb-2">
              <span className="font-display font-bold stat-num" style={{ fontSize: '48px' }}><PriceTag amount={0} lang={legacyLang(lang)} /></span>
              <span className="text-zinc-500 font-mono-jb text-sm">/{translate(lang, 'monthly')}</span>
            </div>
            <p className="text-zinc-500 text-sm mb-8">{translate(lang, 'freeDescription')}</p>
            <ul className="space-y-3 mb-10">
              {freeFeatures.map((f) => (
                <li key={f} className="flex items-start gap-3 text-zinc-300 text-sm">
                  <Check />{f}
                </li>
              ))}
            </ul>
            {accountPlan === 'free' ? <p className="text-sm text-center font-display">{currentLabel}</p>
              : !accountPlan && <Link href="/signup" className="btn-offset btn-offset-ghost w-full px-5 py-3 text-sm font-display block text-center">
                {translate(lang, 'start')}
              </Link>}
          </div>

          {/* Pro */}
          <div id="pricing-pro" className="yv-glass yv-glass--brand p-8 relative">
            {founderSeats > 0 ? (
              <p className="mb-4 rounded-lg px-3 py-2 text-sm font-semibold" style={{ background: 'rgba(232,77,91,0.12)', color: 'var(--yv-brand-lift)' }}>
                {translate(lang, 'founderPrice')} <PriceTag amount={FOUNDER_PRICES.monthly} lang={legacyLang(lang)} />
                /{translate(lang, 'monthly')} · {translate(lang, 'founderSeats', { left: founderSeats, total: FOUNDER_SEAT_LIMIT })}
              </p>
            ) : null}
            <p className="font-mono-jb text-[13px] tracking-wider uppercase mb-4" style={{ color: 'var(--yv-brand-lift)' }}>Pro</p>
            <div className="flex items-baseline gap-1 mb-1">
              {founderSeats > 0 ? <del className="text-zinc-400"><PriceTag amount={PRICES.pro.monthly.eur} lang={legacyLang(lang)} /></del>
                : <span className="font-display font-bold stat-num" style={{ fontSize: '48px' }}><PriceTag amount={PRICES.pro.monthly.eur} lang={legacyLang(lang)} /></span>}
              <span className="text-zinc-500 font-mono-jb text-sm">/{translate(lang, 'monthly')}</span>
            </div>
            <div className="flex items-center gap-2 mb-6 mt-2 p-2.5" style={{ borderRadius: 'var(--yv-radius)', background: 'rgba(124,255,0,0.06)', boxShadow: 'inset 0 1px 0 rgba(124,255,0,.18)' }}>
              <div>
                <p className="font-mono-jb text-[13px] tracking-wider uppercase inline-flex items-center gap-1" style={{ color: '#7CFF00' }}>
                  <StarIcon size={11} /> {translate(lang, 'annualSave')}
                </p>
                <p className="font-display font-bold text-white text-base mt-0.5">
                  {founderSeats > 0 ? <>
                    <del className="mr-2 font-normal text-zinc-400"><PriceTag amount={PRICES.pro.yearly.eur} lang={legacyLang(lang)} /></del>
                    <PriceTag amount={FOUNDER_PRICES.yearly} lang={legacyLang(lang)} />
                  </> : <PriceTag amount={PRICES.pro.yearly.eur} lang={legacyLang(lang)} />}
                  <span className="text-zinc-400 font-mono-jb text-[13px] ml-1">/{translate(lang, 'yearly')}</span>
                </p>
              </div>
            </div>
            <p className="text-zinc-400 text-sm mb-6">{translate(lang, 'proDescription')}</p>
            <ul className="space-y-3 mb-10">
              {proFeatures.map((f) => (
                <li key={f} className="flex items-start gap-3 text-zinc-200 text-sm">
                  <Check color="" />{f}
                </li>
              ))}
            </ul>
            {action('monthly', translate(lang, trialEligible ? 'tryPro' : 'selectPlan') + ' →')}
            {action('yearly', translate(lang, 'annualPro'), actionClass + ' btn-offset-ghost mt-2')}
            <p className="text-center text-zinc-500 text-xs mt-2">
              {trialEligible && (PAYMENTS_OPEN || !accountPlan || accountPlan === 'free') && translate(lang, PAYMENTS_OPEN ? 'noCharge' : 'trialFreeEnd')}
            </p>
          </div>

          {/* Business */}
          <div className="yv-glass p-8 relative" style={{ background: 'linear-gradient(155deg,rgba(0,229,255,0.10),rgba(255,255,255,.02))' }}>
            <p className="font-mono-jb text-[13px] tracking-wider uppercase mb-4" style={{ color: '#00E5FF' }}>Business</p>
            <div className="flex items-baseline gap-1 mb-1">
              <span className="font-display font-bold stat-num" style={{ fontSize: '48px' }}><PriceTag amount={PRICES.business.monthly.eur} lang={legacyLang(lang)} /></span>
              <span className="text-zinc-500 font-mono-jb text-sm">/{translate(lang, 'monthly')}</span>
            </div>
            <div className="flex items-center gap-2 mb-6 mt-2 p-2.5" style={{ borderRadius: 'var(--yv-radius)', background: 'rgba(0,229,255,0.06)', boxShadow: 'inset 0 1px 0 rgba(0,229,255,.2)' }}>
              <div>
                <p className="font-mono-jb text-[13px] tracking-wider uppercase inline-flex items-center gap-1" style={{ color: '#00E5FF' }}>
                  <StarIcon size={11} /> {translate(lang, 'annualSave')}
                </p>
                <p className="font-display font-bold text-white text-base mt-0.5">
                  <PriceTag amount={PRICES.business.yearly.eur} lang={legacyLang(lang)} /><span className="text-zinc-400 font-mono-jb text-[13px] ml-1">/{translate(lang, 'yearly')}</span>
                </p>
              </div>
            </div>
            <p className="text-zinc-400 text-sm mb-6">{translate(lang, 'businessDescription')}</p>
            <ul className="space-y-3 mb-10">
              {businessFeatures.map((f) => (
                <li key={f} className="flex items-start gap-3 text-zinc-200 text-sm">
                  <Check color="" />{f}
                </li>
              ))}
            </ul>
            {action('business_monthly', translate(lang, 'getBusiness'), actionClass,
              { background: 'linear-gradient(165deg,#4dd9ff,#0091b8)', boxShadow: '0 16px 40px -14px rgba(0,229,255,.6), inset 0 1px 0 rgba(255,255,255,.45)' })}
            {action('business_yearly', translate(lang, 'selectPlan'), actionClass + ' btn-offset-ghost mt-2')}
          </div>
        </div>

        {PAYMENTS_OPEN && <p className="text-center text-zinc-500 text-[13px] font-mono-jb mt-6">
          {translate(lang, 'guarantee')} · {translate(lang, 'cancelAnytime')} ·{' '}
          <Link href="/withdraw" className="underline">{lang === 'es' ? 'Desistir del contrato aquí' : 'Withdraw from the contract here'}</Link>
        </p>}

      </div>
    </section>
  );
}
