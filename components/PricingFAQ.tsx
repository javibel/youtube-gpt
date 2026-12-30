import type { Lang } from '@/lib/language';
import { t } from '@/lib/i18n';
import { PAYMENTS_OPEN } from '@/lib/payments';

const questions = [
  ['faqTrialQ', 'faqTrialA'], ['faqCancelQ', 'faqCancelA'], ['faqRefundQ', 'faqRefundA'],
  ['faqPaymentQ', 'faqPaymentA'], ['faqFreeQ', 'faqFreeA'], ['faqLanguagesQ', 'faqLanguagesA'],
  ['faqLimitsQ', 'faqLimitsA'], ['faqInvoiceQ', 'faqInvoiceA'],
] as const;
const paymentQuestions = ['faqCancelQ', 'faqRefundQ', 'faqPaymentQ', 'faqInvoiceQ'];

export default function PricingFAQ({ lang }: { lang: Lang }) {
  const items = questions.filter(([q]) => PAYMENTS_OPEN || !paymentQuestions.includes(q)).map(([q, a]) => ({ question: t(lang, q), answer: t(lang, a) }));
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };

  return (
    <section style={{ background: 'var(--yv-bg-0)' }}>
      <div className="max-w-3xl mx-auto px-6 py-20">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <h2 className="font-display font-bold text-3xl md:text-5xl text-center leading-[0.95] mb-12">
          {t(lang, 'faq')}
        </h2>
        <div className="space-y-3">
          {items.map(({ question, answer }) => (
            <details key={question} className="yv-glass group transition-colors">
              <summary className="flex items-center justify-between gap-4 p-5 cursor-pointer list-none text-white font-display font-bold text-base select-none [&::-webkit-details-marker]:hidden">
                {question}
                <span className="shrink-0 font-mono-jb text-zinc-500 group-open:rotate-45 transition-transform" aria-hidden>+</span>
              </summary>
              <p className="px-5 pb-5 text-zinc-400 text-sm leading-relaxed">{answer}</p>
            </details>
          ))}
        </div>
        <p className="text-center text-zinc-500 text-sm mt-10">
          {t(lang, 'faqContact')}{' '}
          <a href="mailto:hello@ytubviral.com" className="text-white underline hover:no-underline">hello@ytubviral.com</a>
        </p>
      </div>
    </section>
  );
}