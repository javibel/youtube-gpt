'use client';

import { useLocale } from '@/components/LangProvider';
import { t } from '@/lib/i18n';
import LangToggle from '@/components/LangToggle';

export default function PublicNav({ signupHref = '/signup', toolSuffix = '' }: { signupHref?: string; toolSuffix?: string }) {
  const lang = useLocale();

  return (
    <nav className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 sm:px-6 py-3 sm:py-4 border-b" style={{ borderColor: 'var(--yv-border)' }}>
      <div className="contents sm:flex items-center sm:gap-6">
        <a href="/" className="font-display font-bold text-lg text-white">YTubViral</a>
        {/* Tools siempre visible (también en móvil) — acceso claro a las free tools */}
        <a href="/tools" className="font-mono-jb text-[13px] transition" style={{ color: 'var(--yv-text-3)' }}>
          {t(lang, 'tools')}
        </a>
        <div className="hidden sm:flex items-center gap-4">
          <a href={'/trends' + toolSuffix} className="font-mono-jb text-[13px] transition" style={{ color: 'var(--yv-text-3)' }}>
            {t(lang, 'trends')}
          </a>
          <a href={'/seo-score' + toolSuffix} className="font-mono-jb text-[13px] transition" style={{ color: 'var(--yv-text-3)' }}>
            SEO Score
          </a>
          <a href="/blog" className="font-mono-jb text-[13px] transition" style={{ color: 'var(--yv-text-3)' }}>
            Blog
          </a>
        </div>
      </div>
      <div className="contents sm:flex items-center gap-3">
        {/* 04/09: sin esto, un visitante que aterriza directo en una free tool
            (SEO Score, título gratis, etc.) sin pasar por la landing NO TENÍA
            forma de cambiar de idioma — la web servía castellano por defecto
            a todo el mundo (sin geo/Accept-Language) y aquí no había toggle.
            Detectado con Clarity: usuarios de Indonesia/Pakistán/EE.UU. usando
            el generador de títulos gratuito en castellano, sin escape hatch. */}
        <span className="order-2 sm:order-none"><LangToggle /></span>
        <a href="/login" className="font-mono-jb order-1 sm:order-none text-[13px] sm:px-3 py-1.5 whitespace-nowrap transition" style={{ color: 'var(--yv-text-2)' }}>
          {t(lang, 'login')}
        </a>
        <a href={signupHref} className="font-mono-jb order-3 sm:order-none text-[13px] px-3 sm:px-4 py-1.5 whitespace-nowrap rounded-lg transition font-medium" style={{ background: '#e84d5b', color: '#fff' }}>
          {t(lang, 'signup')}
        </a>
      </div>
    </nav>
  );
}
