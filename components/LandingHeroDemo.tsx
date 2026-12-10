'use client';

import { useState } from 'react';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';

const titleKeys = ['demoTitleOne', 'demoTitleTwo', 'demoTitleThree'] as const;

export default function LandingHeroDemo({ lang = 'en' }: { lang?: Lang }) {
  const [showTitles, setShowTitles] = useState(false);

  return (
    <div className="mt-16 max-w-4xl mx-auto">
      <div className="yv-glass yv-glass--lift p-6 md:p-8" style={{ borderRadius: 'var(--yv-radius-xl)' }}>
        <p className="font-mono-jb text-[13px] tracking-wider uppercase text-zinc-400 mb-2">{t(lang, 'sampleTitle')}</p>
        <p className="yv-input text-white text-[15px]">{t(lang, 'demoTopic')}</p>
        <button type="button" onClick={() => setShowTitles(!showTitles)} aria-expanded={showTitles}
          className="btn-offset btn-offset-white mt-5 px-5 py-2.5 text-[13px] font-display">
          {t(lang, 'demoShow')}
        </button>
        {showTitles && (
          <ul className="mt-6 space-y-2" aria-label={t(lang, 'generationExamples')}>
            {titleKeys.map(key => <li key={key} className="yv-glass p-3 text-[15px]">{t(lang, key)}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}