'use client';

import Link from 'next/link';
import { useLocale } from '@/components/LangProvider';
import LangToggle from '@/components/LangToggle';
import LandingHeroDemo from '@/components/LandingHeroDemo';
import LiteYouTube from '@/components/LiteYouTube';
import LandingFeatures from '@/components/LandingFeatures';
import LandingFAQ from '@/components/LandingFAQ';
import PricingSection from '@/components/PricingSection';
import RealTestimonials from '@/components/RealTestimonials';
import type { Lang as Locale } from '@/lib/language';
import { t } from '@/lib/i18n';

// ── Section components ────────────────────────────────────────────────────────

function TopNav({ lang }: { lang: Locale }) {
  // 2026-07-04 (audit E8): trimmed from 6 nav items + a separate "Launch" CTA to 4.
  // Removed 'Generar' (/signup) and 'Equipo' (/gear) — both duplicated something else
  // already in the nav (Generar duplicated the "Empezar gratis" CTA on the right; Equipo
  // is a lower-priority affiliate page already linked from the footer). The standalone
  // "Launch"/"Lanzamiento" link also duplicated the top waitlist banner, so it's gone too.
  const nav = [['#how', t(lang, 'how')], ['/tools', t(lang, 'tools')], ['#pricing', t(lang, 'pricing')], ['/blog', t(lang, 'blog')]];

  return (
    <nav className="sticky top-0 z-50 backdrop-blur-xl" style={{ background: 'rgba(12,10,15,0.72)', boxShadow: 'inset 0 -1px 0 rgba(255,255,255,.08), 0 24px 50px -30px rgba(0,0,0,.8)' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-1.5 group">
          <svg width="18" height="18" viewBox="7 7 18 18" fill="none">
            <circle cx="16" cy="16" r="8" fill="#e84d5b"/>
          </svg>
          <span className="font-display font-bold text-[15px] sm:text-[17px] tracking-tight">
            YTubViral<span style={{ color: 'var(--red)' }}>.</span>com
          </span>
        </Link>

        <div className="hidden md:flex items-center gap-1 rounded-full p-1 font-mono-jb text-[13px] tracking-wider uppercase" style={{ background: 'var(--yv-glass-chip)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.14)' }}>
          {nav.map(([href, label]) => (
            <a key={href} href={href} className="px-3 py-1.5 rounded-full transition text-zinc-400 hover:text-white hover:bg-white/10">
              {label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <LangToggle compact />
          <Link href="/login" className="hidden sm:block text-sm text-zinc-400 hover:text-white transition">
            {t(lang, 'login')}
          </Link>
          <Link href="/signup" className="btn-offset px-3 sm:px-4 py-2 text-[13px] font-display whitespace-nowrap">
            {t(lang, 'start')}
          </Link>
        </div>
      </div>
    </nav>
  );
}

function Hero({ lang }: { lang: Locale }) {
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0" style={{ background: 'var(--yv-light-hero)' }} />
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 50% at 50% 0%,rgba(232,77,91,0.18),transparent 70%)' }} />
      <div className="absolute inset-x-0 top-[10%] font-display font-bold text-center select-none pointer-events-none opacity-[0.022] whitespace-nowrap leading-none" style={{ fontSize: 'clamp(110px,28vw,400px)' }}>YTUBVIRAL</div>

      <div className="relative max-w-7xl mx-auto px-6 pt-16 pb-20">
        <h1 className="font-display font-bold text-center leading-[0.95] tracking-tight" style={{ fontSize: 'clamp(44px,7vw,104px)' }}>
          <span className="block">{t(lang, 'heroTitle')}</span>
          <span className="block red-underline">{t(lang, 'heroAccent')}</span>
        </h1>

        <p className="max-w-2xl mx-auto text-center text-zinc-400 text-lg md:text-xl mt-8 leading-relaxed">
          {t(lang, 'heroDescription')}
        </p>

        <div className="flex flex-col sm:flex-row gap-4 justify-center mt-10">
          <Link href="/seo-score" className="btn-offset px-8 py-4 text-[15px] font-display font-bold">
            {t(lang, 'seoAction')} →
          </Link>
          <Link href="/signup" className="btn-offset btn-offset-ghost px-8 py-4 text-[15px] font-display font-bold inline-flex items-center gap-2 justify-center">
            {t(lang, 'signup')}
          </Link>
        </div>

        <LandingHeroDemo lang={lang} />
      </div>
    </section>
  );
}

function DemoVideo({ lang }: { lang: Locale }) {
  return (
    <section className="py-20" style={{ background: 'var(--yv-bg-0)' }}>
      <div className="max-w-3xl mx-auto px-6">
        <h2 className="font-display font-bold text-3xl md:text-4xl text-center mb-4">
          {t(lang, 'demo')}
        </h2>
        <p className="text-zinc-400 text-center mb-10 max-w-2xl mx-auto">
          {t(lang, 'demoText')}
        </p>
        <div className="relative w-full overflow-hidden yv-glass yv-glass--lift" style={{ paddingBottom: '56.25%', borderRadius: 'var(--yv-radius-xl)' }}>
          {/* Facade: el player de YouTube (~1MB) solo carga al hacer clic (A2) */}
          <LiteYouTube videoId="sTvct-XXyGk" title={t(lang, 'demo')} />
        </div>
      </div>
    </section>
  );
}

function HowItWorks({ lang }: { lang: Locale }) {
  const steps = [
    ['seoAction', 'seoIntro'], ['connectChannel', 'connectText'], ['generate', 'generateTitlesText'],
  ] as const;

  return (
    <section id="how" className="relative" style={{ background: 'var(--yv-bg-0)' }}>
      <div className="relative max-w-7xl mx-auto px-6 py-24">
        <div className="flex items-end justify-between flex-wrap gap-4 mb-14">
          <div>
            <h2 className="font-display font-bold text-4xl md:text-6xl leading-[0.95] max-w-2xl">
              {t(lang, 'how')}
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 relative gap-4">
          <div className="hidden md:block absolute top-12 left-[16%] right-[16%] h-px" style={{ background: 'linear-gradient(90deg,transparent,var(--yv-brand),transparent)' }} />
          {steps.map(([title, description], i) => (
            <div key={i} className="relative p-6 md:p-8">
              <div className="yv-glass yv-glass--brand relative z-10 w-24 h-24 flex items-center justify-center mb-6">
                <span className="font-display font-bold text-4xl">{i + 1}</span>
              </div>
              <h3 className="font-display font-bold text-2xl mb-3">{t(lang, title)}</h3>
              <p className="text-zinc-400 leading-relaxed">{t(lang, description)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCTA({ lang }: { lang: Locale }) {
  return (
    <section className="relative overflow-hidden" style={{ background: 'var(--yv-bg-0)' }}>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 100%,rgba(232,77,91,0.25),transparent 70%)' }} />
      <div className="relative max-w-4xl mx-auto px-6 py-28 text-center">
        <h2 className="font-display font-bold leading-[0.9]" style={{ fontSize: 'clamp(40px,8vw,96px)' }}>
          {t(lang, 'generateTitles')}
        </h2>
        <p className="text-zinc-400 text-lg md:text-xl mt-8 max-w-xl mx-auto">
          {t(lang, 'seoIntro')}
        </p>
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href="/seo-score" className="btn-offset inline-flex px-10 py-4 text-base font-display font-bold">
            {t(lang, 'seoAction')} →
          </Link>
          <Link href="/signup" className="text-zinc-400 hover:text-white text-sm font-mono-jb underline underline-offset-2 transition">
            {t(lang, 'signup')}
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer({ lang }: { lang: Locale }) {
  const links = [
    ['/tools', 'tools'], ['/extension', 'extension'], ['/pricing', 'pricing'], ['/blog', 'blog'],
    ['/terms', 'terms'], ['/privacy', 'privacy'], ['/legal', 'legal'], ['mailto:hello@ytubviral.com', 'contact'],
  ] as const;
  return (
    <footer className="mx-auto max-w-7xl px-6 py-10 border-t border-white/10">
      <nav className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-zinc-400" aria-label="YTubViral">
        {links.map(([href, label]) => <a href={href} key={href} className="hover:text-white">{t(lang, label)}</a>)}
      </nav>
      <p className="mt-6 text-sm text-zinc-500">© 2026 YTubViral</p>
    </footer>
  );
}

// ── Main content ────────────────────────────────────────────────────────────

export default function LandingContent({ jsonLd }: { jsonLd: object[] }) {
  const lang = useLocale();

  return (
    <div className="min-h-screen" style={{ background: 'var(--yv-bg-0)', color: 'var(--yv-text-1)' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <TopNav lang={lang} />
      <Hero lang={lang} />
      <DemoVideo lang={lang} />
      <HowItWorks lang={lang} />
      <LandingFeatures lang={lang} />
      <PricingSection lang={lang} />
      <RealTestimonials lang={lang} />
      <LandingFAQ lang={lang} />
      <FinalCTA lang={lang} />
      <Footer lang={lang} />
    </div>
  );
}
