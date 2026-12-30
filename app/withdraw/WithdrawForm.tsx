'use client';

import { useState, type FormEvent } from 'react';
import { useLang } from '@/components/LangProvider';

const field = 'mt-1 w-full rounded-lg px-3 py-2.5 text-white bg-white/5 border border-white/15';

export default function WithdrawForm({ account }: { account: { name: string; email: string; plan: string } | null }) {
  const lang = useLang();
  const t = (es: string, en: string) => lang === 'es' ? es : en;
  const [name, setName] = useState(account?.name ?? '');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'unsent' | 'error' | 'repeated'>('idle');
  const [at, setAt] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('busy');
    try {
      const response = await fetch('/api/withdraw', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      if (response.status === 429) return setState('repeated');
      if (!response.ok) return setState('error');
      const result = await response.json();
      setAt(result.at);
      setState(result.acknowledged ? 'done' : 'unsent');
    } catch { setState('error'); }
  }

  return (
    <main className="min-h-screen grain" style={{ background: 'var(--ink)', color: 'var(--text)' }}>
      <div className="max-w-xl mx-auto px-6 py-16 space-y-6">
        <a href="/" className="font-display font-bold text-[14px] text-white">YTubViral.com</a>
        <h1 className="font-display font-bold text-3xl text-white">{t('Desistir del contrato', 'Withdraw from the contract')}</h1>
        <p className="text-zinc-300 text-sm leading-relaxed">{t(
          'Tienes 14 días naturales desde la contratación para desistir sin dar motivos. Te devolvemos todo lo que hayas pagado, aunque ya hayas usado el servicio.',
          'You have 14 calendar days from the purchase to withdraw without giving a reason. We refund everything you paid, even if you have already used the service.')}</p>
        {state === 'done' || state === 'unsent' ? (
          <p role="status" className="text-sm text-white leading-relaxed">
            {t('Desistimiento recibido el', 'Withdrawal received on')} {at}. {state === 'done'
              ? t('Te hemos enviado el acuse de recibo por correo.', 'We have emailed you the acknowledgement.')
              : t('No hemos podido confirmar el correo de acuse. Guarda esta página o escribe a hello@ytubviral.com.', 'We could not confirm the acknowledgement email. Save this page or write to hello@ytubviral.com.')}
          </p>
        ) : account ? (
          <form onSubmit={submit} className="space-y-4 text-sm text-zinc-300">
            <label className="block">{t('Tu nombre', 'Your name')}
              <input className={field} value={name} onChange={e => setName(e.target.value)} required maxLength={120} autoComplete="name" />
            </label>
            <p>{t('Contrato', 'Contract')}: <b className="text-white">YTubViral {account.plan}</b></p>
            <p>{t('Enviaremos el acuse de recibo a', 'We will send the acknowledgement to')}: <b className="text-white break-all">{account.email}</b></p>
            <button type="submit" disabled={state === 'busy' || !name.trim()} className="btn-offset px-5 py-3 font-display font-bold disabled:opacity-60">
              {t('Confirmar desistimiento', 'Confirm withdrawal')}
            </button>
            {state === 'error' && <p role="alert" className="text-red-300">{t('No se ha podido registrar. Inténtalo de nuevo o escribe a hello@ytubviral.com.', 'It could not be recorded. Try again or write to hello@ytubviral.com.')}</p>}
            {state === 'repeated' && <p role="alert" className="text-red-300">{t('Ya hemos recibido tu desistimiento hoy. Si te falta el acuse, escribe a hello@ytubviral.com.', 'We already received your withdrawal today. If the acknowledgement is missing, write to hello@ytubviral.com.')}</p>}
          </form>
        ) : (
          <p className="text-sm text-zinc-300">
            <a href="/login" className="text-white underline">{t('Inicia sesión', 'Log in')}</a> {t('con la cuenta del contrato y vuelve a esta página, o usa el modelo de abajo.', 'with the account that holds the contract and come back to this page, or use the form below.')}
          </p>
        )}
        <details className="text-sm text-zinc-400">
          <summary className="cursor-pointer text-zinc-300">{t('También puedes desistir por correo', 'You can also withdraw by email')}</summary>
          <p className="mt-3 whitespace-pre-line leading-relaxed">{t(
            'Envía este texto a hello@ytubviral.com:\n\nA la atención de Javier Jimeno Plata (YTubViral), Barcelona, España, hello@ytubviral.com.\nPor la presente le comunico que desisto de mi contrato de prestación del siguiente servicio: YTubViral (Pro o Business).\nContratado el: \nNombre: \nDomicilio: \nCorreo de la cuenta: \nFecha: ',
            'Send this text to hello@ytubviral.com:\n\nTo Javier Jimeno Plata (YTubViral), Barcelona, Spain, hello@ytubviral.com.\nI hereby give notice that I withdraw from my contract for the provision of the following service: YTubViral (Pro or Business).\nOrdered on: \nName: \nAddress: \nAccount email: \nDate: ')}</p>
        </details>
        <a href="/terms" className="block text-sm text-zinc-400 underline">{t('Condiciones completas', 'Full terms')}</a>
      </div>
    </main>
  );
}
