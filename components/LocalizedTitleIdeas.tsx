import ToolNextStep from '@/components/ToolNextStep';
import { NICHES, getNiche } from '@/lib/niches-data';
import type { Lang } from '@/lib/language';
import { toolText } from '@/lib/i18n/tools';
import { titleIdeaNiche, titleIdeas } from '@/lib/i18n/tools/title-ideas';
import { toolPath } from '@/lib/tool-routes';

export default function LocalizedTitleIdeas({ lang, incoming, choice }: { lang: Lang; incoming: string; choice?: string }) {
  const active = choice ? getNiche(choice) : undefined;
  const path = toolPath(lang, 'youtube-title-ideas');

  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl font-bold text-white">{toolText(lang, 'pickNiche')}</h2>
      <div className="flex flex-wrap gap-2">
        {NICHES.map(niche => (
          <a key={niche.slug} className="yv-chip px-3 py-2 text-sm" aria-current={active === niche ? 'true' : undefined}
            href={`${path}?niche=${niche.slug}${incoming ? '&' + incoming : ''}#ideas`}>{titleIdeaNiche(lang, niche)}</a>
        ))}
      </div>
      {active && <div id="ideas" className="yv-card space-y-3 p-5">
        <h3 className="font-display text-lg font-bold text-white">{titleIdeaNiche(lang, active)}</h3>
        <ul className="list-disc space-y-2 pl-5 text-sm" style={{ color: 'var(--yv-text-2)' }}>
          {titleIdeas(lang, active).map(title => <li key={title}>{title}</li>)}
        </ul>
        <ToolNextStep lang={lang} slug="youtube-title-ideas" />
      </div>}
    </section>
  );
}
