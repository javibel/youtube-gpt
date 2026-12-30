'use client';

import { useState, type CSSProperties } from 'react';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';

export default function PlanInterestButton({ plan, locale, className, style }: {
  plan: 'pro' | 'business'; locale: Lang; className?: string; style?: CSSProperties;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  async function register() {
    setState('busy');
    try {
      const response = await fetch('/api/plan-interest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan }),
      });
      setState(response.ok ? 'done' : 'error');
    } catch { setState('error'); }
  }
  if (state === 'done') return <p role="status" className="mt-2 text-sm text-center" style={{ color: 'var(--yv-ok)' }}>{t(locale, 'notifyDone')}</p>;
  return <>
    <button type="button" className={className} style={style} onClick={register} disabled={state === 'busy'}>
      {t(locale, 'notifyPlan', { plan: plan === 'pro' ? 'Pro' : 'Business' })}
    </button>
    <p className="mt-2 text-xs text-center text-zinc-400">{t(locale, 'notifyNote')}</p>
    {state === 'error' && <p role="alert" className="mt-2 text-sm text-red-300">{t(locale, 'notifyError')}</p>}
  </>;
}
