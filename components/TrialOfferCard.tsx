'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/components/LangProvider';
import { CrossIcon } from '@/components/icons';
import { t } from '@/lib/i18n';
import { PAYMENTS_OPEN } from '@/lib/payments';
import { hostedCheckoutError, requestHostedCheckout } from '@/lib/hosted-checkout-client';
import { trackWebUpgrade } from '@/lib/monetization-funnel-client';

const DISMISSED = 'ytv_trial_offer_off';

// Shown under a finished result: most creators generate once and never see a price,
// so the no-card trial is offered where they have just seen what the product does.
export default function TrialOfferCard({ className = '' }: { className?: string }) {
  const locale = useLocale();
  const lang = locale === 'es' ? 'es' : 'en';
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  useEffect(() => {
    try { if (localStorage.getItem(DISMISSED) === '1') return; } catch {}
    const controller = new AbortController();
    fetch('/api/stripe/sync?trial=1', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (controller.signal.aborted || data?.eligible !== true) return;
        setVisible(true);
        trackWebUpgrade('upgrade_shown', 'generate');
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!visible) return null;

  async function start() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    trackWebUpgrade('upgrade_clicked', 'generate');
    try { window.location.href = await requestHostedCheckout('monthly', lang); }
    catch (reason) { setError(hostedCheckoutError(reason, lang)); }
    finally { inFlight.current = false; setBusy(false); }
  }

  function dismiss() {
    setVisible(false);
    try { localStorage.setItem(DISMISSED, '1'); } catch {}
  }

  return (
    <aside className={`yv-card relative p-5 text-left ${className}`} style={{ borderColor: 'rgba(0,217,255,0.3)' }}>
      <button type="button" onClick={dismiss} aria-label={lang === 'es' ? 'Cerrar' : 'Close'}
        className="absolute right-3 top-3 text-zinc-500 transition hover:text-white">
        <CrossIcon size={14} />
      </button>
      <p className="pr-6 font-display font-semibold text-white">{t(locale, 'proTitle')}</p>
      <p className="mt-1 text-sm" style={{ color: 'var(--yv-text-2)' }}>{t(locale, 'proText')}</p>
      <button type="button" onClick={start} disabled={busy}
        className="btn-offset mt-4 px-5 py-3 font-display text-sm disabled:opacity-40">
        {t(locale, busy ? 'signInStripe' : 'tryPro')}
      </button>
      <p className="mt-3 text-[13px]" style={{ color: 'var(--yv-text-3)' }}>{t(locale, PAYMENTS_OPEN ? 'noCharge' : 'trialFreeEnd')}</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </aside>
  );
}
