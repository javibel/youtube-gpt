'use client';

import { useEffect, useState } from 'react';
import { useLang } from '@/components/LangProvider';

// Consentimiento de cookies (RGPD/AEPD).
// - ytv_consent=accepted|rejected. Aceptar: 365d. Rechazar: 180d (no re-preguntar enseguida).
// - Gatea las cookies de atribución (ytv_utm, ytv_aff). Las esenciales (sesión e invitación) y de
//   preferencia (ytubviral_lang, la pone el usuario al elegir idioma) están exentas.
// - Si algún día se añade GA u otro tercero, DEBE cargarse solo si hasTrackingConsent().
// - Evento 'ytv-consent' al decidir; 'ytv-consent-open' reabre el banner (retirar consentimiento).

export function hasTrackingConsent(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((c) => c === 'ytv_consent=accepted');
}

export function consentDecided(): boolean {
  if (typeof document === 'undefined') return true;
  return document.cookie.split('; ').some((c) => c.startsWith('ytv_consent='));
}

// Cookies que SOLO existen si hubo consentimiento. Al retirarlo hay que borrarlas:
// el art. 7.3 del RGPD exige que retirar el consentimiento sea tan fácil como darlo
// y que el tratamiento CESE — no basta con dejar de poner cookies nuevas. Antes del
// 03/09/2026 rechazar desde el pie no borraba nada: _clck/_clsk de Clarity seguían
// hasta un año y la grabación continuaba hasta recargar.
// _clck / _clsk las pone Clarity en nuestro propio dominio, así que sí podemos borrarlas.
const CONSENT_GATED_COOKIES = ['ytv_utm', 'ytv_aff', '_clck', '_clsk'];

function deleteCookie(name: string) {
  const base = `${name}=;path=/;max-age=0;samesite=lax`;
  document.cookie = base;
  // Clarity las escribe en el dominio raíz; sin el atributo Domain no se borran.
  const host = window.location.hostname.replace(/^www\./, '');
  document.cookie = `${base};domain=.${host}`;
}

export function purgeConsentGatedCookies() {
  if (typeof document === 'undefined') return;
  CONSENT_GATED_COOKIES.forEach(deleteCookie);
}

function setConsent(value: 'accepted' | 'rejected') {
  const days = value === 'accepted' ? 365 : 180;
  document.cookie = `ytv_consent=${value};path=/;max-age=${days * 86400};samesite=lax`;
  if (value === 'rejected') purgeConsentGatedCookies();
  window.dispatchEvent(new CustomEvent('ytv-consent', { detail: value }));
}

export default function CookieConsent() {
  const lang = useLang();
  const [visible, setVisible] = useState(false);
  const t = (es: string, en: string) => (lang === 'en' ? en : es);

  useEffect(() => {
    if (!consentDecided()) setVisible(true);
    const open = () => setVisible(true);
    window.addEventListener('ytv-consent-open', open);
    return () => window.removeEventListener('ytv-consent-open', open);
  }, []);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label={t('Consentimiento de cookies', 'Cookie consent')}
      className="fixed bottom-0 inset-x-0 z-[200] backdrop-blur-md"
      style={{ background: 'rgba(12,10,15,0.92)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.1), 0 -20px 50px -20px rgba(0,0,0,.7)' }}
    >
      <div className="max-w-5xl mx-auto px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <p className="text-zinc-300 text-sm leading-relaxed flex-1">
          {t(
            'Usamos cookies propias, y solo con tu consentimiento una de analítica de uso (Microsoft Clarity). Sin publicidad. Las de sesión e idioma son necesarias y no se desactivan.',
            'We use first-party cookies, and only with your consent one for usage analytics (Microsoft Clarity). No advertising. Session and language cookies are necessary and always on.'
          )}{' '}
          <a href="/privacy" className="underline text-zinc-400 hover:text-white transition">
            {t('Más información', 'Learn more')}
          </a>
        </p>
        <div className="flex gap-3 shrink-0">
          <button
            onClick={() => { setConsent('rejected'); setVisible(false); }}
            className="btn-offset btn-offset-ghost px-5 py-2.5 text-[13px] font-display"
          >
            {t('Rechazar', 'Reject')}
          </button>
          <button
            onClick={() => { setConsent('accepted'); setVisible(false); }}
            className="btn-offset px-5 py-2.5 text-[13px] font-display"
          >
            {t('Aceptar', 'Accept')}
          </button>
        </div>
      </div>
    </div>
  );
}
