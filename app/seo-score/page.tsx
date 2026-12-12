import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getServerLang } from '@/lib/server-lang';
import { toolAlternates } from '@/lib/tool-routes';
import { localizedMetadata } from '@/lib/i18n/metadata';
import SeoScoreClient from './SeoScoreClient';

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...localizedMetadata('/seo-score', await getServerLang(), 'videoSeo', 'heroDescription'),
    alternates: { canonical: toolAlternates('seo-score')['x-default'] },
  };
}

export default function SeoScorePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--yv-light)', color: 'var(--yv-text-1)' }}>
        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
    }>
      <SeoScoreClient />
    </Suspense>
  );
}
