'use client';

import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { type ValueOfferMoment, type CheckoutPlan, type VALUE_OFFER_CAMPAIGN } from '@/lib/checkout-contract';
import { hostedCheckoutError, requestHostedCheckout } from '@/lib/hosted-checkout-client';

export default function PricingCheckout({ plan, lang, locale = lang, auto, campaign, moment, className, style, children }: {
  plan: CheckoutPlan;
  lang: 'es' | 'en';
  locale?: Lang;
  auto?: boolean;
  moment?: ValueOfferMoment;
  campaign?: typeof VALUE_OFFER_CAMPAIGN;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const started = useRef(false), inFlight = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function openCheckout() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try { window.location.href = await requestHostedCheckout(plan, lang, campaign, moment); }
    catch (error) { setError(hostedCheckoutError(error, lang)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  useEffect(() => {
    if (auto && !started.current) {
      started.current = true;
      void openCheckout();
    }
  }, [auto]);
  return <>
    <button type="button" className={className} style={style} onClick={openCheckout} disabled={busy}>
      {busy ? t(locale, 'signInStripe') : children}
    </button>
    {error && <p role="alert" className="text-sm text-red-300 mt-2">{error}</p>}
  </>;
}
