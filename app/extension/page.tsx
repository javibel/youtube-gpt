import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { getServerLang } from '@/lib/server-lang';
import { t } from '@/lib/i18n';
import { localizedMetadata } from '@/lib/i18n/metadata';
import LangToggle from '@/components/LangToggle';
import { ExtensionDetector } from './ExtensionDetector';
import { CREATOR_REFERRAL_COOKIE, creatorReferralCode } from '@/lib/creator-referral-code';
import manifest from '@/chrome-extension/manifest.json';

// Read from the extension's own manifest so this badge can't go stale again
// (was hardcoded and drifted to "v1.4" while the published version moved to 2.6.1).
const EXTENSION_VERSION = manifest.version;

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...localizedMetadata('/extension', await getServerLang(), 'extTitle', 'extDescription'),
    openGraph: { images: [{ url: '/og-extension.webp', width: 1200, height: 630 }] },
  };
}

const CHROME_STORE_URL = 'https://chromewebstore.google.com/detail/ytubviral-para-youtube/gkjecjfhdmfbhhcemcjdkjkcdbljkcfh';

const featureMessages = [
  ['videoSeo', 'extScoreDesc'], ['studio', 'extStudioDesc'], ['channel', 'extChannelDesc'],
  ['keywords', 'extKeywordsDesc'], ['outliers', 'extOutliersDesc'], ['aiTitles', 'extTitlesDesc'],
] as const;
const stepMessages = [
  ['extInstall', 'extStep1'], ['login', 'extStep2'], ['youtube', 'extStep3'],
] as const;

const featureIcons = [
  /* SEO Score */ <svg key="0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>,
  /* Studio */ <svg key="1" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 7h3v3H7z"/><path d="M14 7h3"/><path d="M14 11h3"/><path d="M7 14h10"/></svg>,
  /* Channel */ <svg key="2" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3v18h18"/><path d="m7 16 4-8 4 5 5-7"/></svg>,
  /* Keywords */ <svg key="3" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>,
  /* Outlier */ <svg key="4" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>,
  /* AI Titles */ <svg key="5" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>,
];

export default async function ExtensionPage({ searchParams }: {
  searchParams: Promise<{ ref?: string | string[]; utm_source?: string | string[] }>;
}) {
  const [params, cookieStore, lang] = await Promise.all([searchParams, cookies(), getServerLang()]);
  const referral = creatorReferralCode(params.ref) ?? creatorReferralCode(cookieStore.get(CREATOR_REFERRAL_COOKIE)?.value);
  const welcome = params.utm_source === 'cws_install';
  const signupParams = new URLSearchParams();
  if (referral) signupParams.set('ref', referral);
  if (welcome) signupParams.set('utm_source', 'cws_install');
  if (referral || welcome) signupParams.set('lang', lang);
  const signupHref = signupParams.size ? '/signup?' + signupParams.toString() : '/signup';


  return (
    <div className="min-h-screen grain" style={{ background: 'var(--ink)', color: 'var(--text)' }}>

      {/* Nav */}
      <header className="border-b" style={{ borderColor: 'var(--line)', background: 'rgba(10,10,10,0.92)' }}>
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-1.5">
            <svg width="16" height="16" viewBox="7 7 18 18" fill="none">
              <circle cx="16" cy="16" r="8" fill="#e84d5b"/>
            </svg>
            <span className="font-display font-bold text-[16px] tracking-tight">YTubViral<span style={{ color: 'var(--red)' }}>.</span>com</span>
          </Link>
          <div className="flex items-center gap-3">
            <LangToggle />
            <Link href="/login" className="font-mono-jb text-[13px] tracking-wider text-zinc-500 hover:text-white transition">{t(lang, 'login')}</Link>
            <a href={signupHref} className="btn-offset px-4 py-1.5 text-[13px] font-display">{t(lang, 'signup')}</a>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-4xl mx-auto px-6 py-20 text-center">
        <p className="font-mono-jb text-[13px] tracking-[0.3em] uppercase mb-6" style={{ color: 'var(--red)' }}>
          {t(lang, 'extension')} v{EXTENSION_VERSION}
        </p>

        <h1 className="font-display font-bold text-4xl md:text-5xl mb-6 leading-tight">
          {t(lang, 'extTitle')}
        </h1>

        <p className="text-zinc-400 text-lg max-w-2xl mx-auto mb-10 leading-relaxed">
          {t(lang, 'extDescription')}
        </p>

        <ExtensionDetector
          installUrl={CHROME_STORE_URL}
          installLabel={t(lang, 'extInstall')}
          installedLabel={t(lang, 'extInstalled')}
        />
        {(referral || welcome) && (
          <div className="mt-6">
            <p className="text-sm mb-3">{t(lang, referral ? 'extInvite' : 'extWelcome')}</p>
            <a href={signupHref} className="underline">{t(lang, 'signup')}</a>
          </div>
        )}
      </section>

      {/* Features */}
      <section className="max-w-4xl mx-auto px-6 pb-20">
        <h2 className="font-display font-bold text-2xl text-center mb-10">{t(lang, 'extFeatures')}</h2>
        <div className="grid md:grid-cols-2 gap-5">
          {featureMessages.map(([title, description], i) => (
            <div key={title} className="soft-card p-6">
              <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-4" style={{ background: 'rgba(232,77,91,0.12)', color: 'var(--red)' }}>
                {featureIcons[i]}
              </div>
              <h3 className="font-display font-bold text-sm mb-2">{t(lang, title)}</h3>
              <p className="text-zinc-500 text-[13px] leading-relaxed">{t(lang, description)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-4xl mx-auto px-6 pb-20">
        <h2 className="font-display font-bold text-2xl text-center mb-10">{t(lang, 'extSteps')}</h2>
        <div className="flex flex-col gap-5 max-w-xl mx-auto">
          {stepMessages.map(([title, description], i) => (
            <div key={i} className="flex gap-5 items-start">
              <div className="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-lg"
                style={{ background: 'var(--red)', color: '#fff', boxShadow: '0 6px 18px -6px rgba(232,77,91,0.6)' }}>
                {i + 1}
              </div>
              <div>
                <div className="font-display font-semibold text-sm mb-1">{t(lang, title)}</div>
                <div className="text-zinc-500 text-[13px] leading-relaxed">{t(lang, description)}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA bottom */}
      <section className="border-t py-16" style={{ borderColor: 'var(--line)' }}>
        <div className="max-w-2xl mx-auto px-6 text-center">
          <p className="text-zinc-600 text-[13px] mb-5">
            {t(lang, 'extAccount')}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a href={signupHref} className="btn-offset px-6 py-2.5 text-sm font-display">
              {t(lang, 'signup')}
            </a>
            <Link href="/dashboard" className="btn-offset-ghost px-6 py-2.5 text-sm font-display" style={{ background: 'transparent', color: 'var(--text)' }}>
              {t(lang, 'dashboard')}
            </Link>
          </div>
        </div>
      </section>

    </div>
  );
}
