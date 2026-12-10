import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/language';

const questions = [
  ['faqSeo', 'videoSeoNotice'], ['faqFreeQ', 'faqFreeA'],
  ['faqLanguagesQ', 'faqLanguagesA'], ['faqCancelQ', 'faqCancelA'],
] as const;

export default function LandingFAQ({ lang = 'en' }: { lang?: Lang }) {
  return (
    <section style={{ background: 'var(--yv-bg-1)' }}>
      <div className="max-w-4xl mx-auto px-6 py-24">
        <h2 className="font-display font-bold text-4xl md:text-6xl mb-12">
          {t(lang, 'faq')}
        </h2>
        <div className="yv-glass overflow-hidden divide-y divide-white/10">
          {questions.map(([question, answer]) => (
            <details key={question} className="p-6">
              <summary className="font-display font-semibold text-lg cursor-pointer">{t(lang, question)}</summary>
              <p className="leading-relaxed text-zinc-400 mt-3">{t(lang, answer)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}