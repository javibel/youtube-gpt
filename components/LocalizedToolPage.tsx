import type { ReactNode } from 'react';
import { LANGUAGES, LANGUAGE_NAMES, type Lang } from '@/lib/language';
import { t } from '@/lib/i18n';
import { toolCopy, toolText } from '@/lib/i18n/tools';
import { CHROME_STORE, TOOL_SLUGS, toolCampaign, toolPath, type ToolSlug } from '@/lib/tool-routes';
import PublicNav from '@/components/PublicNav';
import { ToolCampaign } from './ToolNextStep';

export default function LocalizedToolPage({ lang, slug, incoming, children }: {
  lang: Lang;
  slug: ToolSlug;
  incoming: string;
  children: ReactNode;
}) {
  const copy = toolCopy(lang, slug);
  const campaign = toolCampaign(lang, slug, incoming);
  const suffix = incoming ? '?' + incoming : '';

  return (
    <div className="min-h-screen grain" style={{ background: 'var(--ink)', color: 'var(--text)' }}>
      <PublicNav toolSuffix={suffix} signupHref={`/signup?lang=${lang}&${campaign}`} />
      <main className="mx-auto max-w-4xl space-y-8 px-6 py-10 [overflow-wrap:anywhere]">
        <header className="space-y-3">
          <h1 className="font-display text-4xl font-bold text-white">{copy.title}</h1>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--yv-text-2)' }}>{copy.description}</p>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--yv-text-2)' }}>{copy.guide}</p>
        </header>
        <ToolCampaign value={campaign}>{children}</ToolCampaign>
        <section aria-labelledby="tool-faq" className="space-y-4">
          <h2 id="tool-faq" className="font-display text-2xl font-bold text-white">{toolText(lang, 'faq')}</h2>
          {copy.faq.map(([question, answer]) => (
            <details key={question} className="yv-card p-4">
              <summary className="cursor-pointer font-medium text-white">{question}</summary>
              <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--yv-text-2)' }}>{answer}</p>
            </details>
          ))}
        </section>
        <nav aria-label={t(lang, 'tools')} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {TOOL_SLUGS.filter(tool => tool !== slug).map(tool => (
            <a key={tool} className="underline underline-offset-4" href={toolPath(lang, tool) + suffix}>{toolCopy(lang, tool).title}</a>
          ))}
        </nav>
        <nav aria-label={t(lang, 'language')} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {LANGUAGES.map(language => (
            <a key={language} href={toolPath(language, slug) + suffix} lang={language === 'pt' ? 'pt-BR' : language}
              aria-current={language === lang ? 'page' : undefined} className="underline underline-offset-4">
              {LANGUAGE_NAMES[language]}
            </a>
          ))}
        </nav>
        <div className="yv-card flex flex-wrap items-center gap-4 p-5">
          <a className="btn-offset px-5 py-3 text-sm font-bold" href={`${CHROME_STORE}?${campaign}`}>
            {toolText(lang, 'install')}
          </a>
          {slug !== 'title-analyzer' && (
            <a className="px-2 py-3 text-sm font-bold underline underline-offset-4"
              href={`/signup?lang=${lang}&${campaign}`}>{t(lang, 'signup')}</a>
          )}
        </div>
      </main>
    </div>
  );
}
