import Link from 'next/link';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';

const features = [
  ['/seo-score', 'videoSeo', 'extScoreDesc', 'target'],
  ['/generate', 'aiTitles', 'generateTitlesText', 'brain'],
  ['/extension', 'extension', 'extDescription', 'globe'],
  ['/features/keyword-research', 'keywords', 'extKeywordsDesc', 'target'],
  ['/features/channel-analytics', 'channel', 'extChannelDesc', 'bar-chart'],
  ['/trends', 'trends', 'trendsText', 'trend'],
] as const;

export default function LandingFeatures({ lang = 'en' }: { lang?: Lang }) {
  return (
    <section className="py-16" style={{ background: 'var(--yv-bg-0)' }}>
      <div className="max-w-6xl mx-auto px-6">
        <h2 className="font-display font-bold text-3xl md:text-5xl text-center mb-8">{t(lang, 'landingFeatures')}</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {features.map(([href, title, description, icon]) => (
            <Link href={href} key={href} className="yv-glass yv-glass--hover p-6">
              <img src={'/icons/' + icon + '.webp'} alt="" width={40} height={40} />
              <h3 className="font-display font-bold text-lg mt-3">{t(lang, title)}</h3>
              <p className="text-sm text-zinc-400 mt-2">{t(lang, description)}</p>
            </Link>
          ))}
        </div>
        <div className="mt-8 text-center">
          <Link href="/tools" className="yv-chip px-5 py-2.5">{t(lang, 'freeTools')} →</Link>
        </div>
      </div>
    </section>
  );
}