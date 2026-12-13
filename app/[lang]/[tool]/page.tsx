import ToolNextStep from '@/components/ToolNextStep';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isLang } from '@/lib/language';
import { toolCopy, toolText } from '@/lib/i18n/tools';
import { isToolSlug, incomingCampaign, toolAlternates, toolPath, TOOL_ORIGIN } from '@/lib/tool-routes';
import LocalizedToolPage from '@/components/LocalizedToolPage';
import { PublicSeoScore } from '@/app/seo-score/SeoScoreClient';
import CtrCalculatorClient from '@/app/ctr-calculator/CtrCalculatorClient';
import EngagementRateClient from '@/app/engagement-rate-calculator/EngagementRateClient';
import MoneyCalculatorClient from '@/app/youtube-money-calculator/MoneyCalculatorClient';
import TitleAnalyzerClient from '@/app/title-analyzer/TitleAnalyzerClient';
import { PublicTrends } from '@/app/trends/TrendsClient';
import { LocalizedEmbedSnippet } from '@/app/embed/EmbedSnippet';
import LocalThumbnailPreview from '@/components/LocalThumbnailPreview';
import LocalizedTitleIdeas from '@/components/LocalizedTitleIdeas';

type Props = {
  params: Promise<{ lang: string; tool: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function resolveTool(params: Props['params']) {
  const { lang, tool } = await params;
  if (!isLang(lang) || !isToolSlug(tool)) notFound();
  return { lang, tool };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, tool } = await resolveTool(params);
  const { title, description } = toolCopy(lang, tool);
  const canonical = TOOL_ORIGIN + toolPath(lang, tool);
  return {
    title,
    description,
    alternates: { canonical, languages: toolAlternates(tool) },
    openGraph: { title, description, url: canonical, type: 'website', siteName: 'YTubViral' },
    twitter: { title, description, card: 'summary_large_image' },
  };
}

export default async function ToolPage({ params, searchParams }: Props) {
  const { lang, tool } = await resolveTool(params);

  const query = await searchParams;
  const incoming = incomingCampaign(query);
  const niche = query?.niche;

  return (
    <LocalizedToolPage lang={lang} slug={tool} incoming={incoming}>
      {tool === 'seo-score' && <PublicSeoScore />}
      {tool === 'ctr-calculator' && <CtrCalculatorClient embedded />}
      {tool === 'engagement-rate-calculator' && <EngagementRateClient embedded />}
      {tool === 'youtube-money-calculator' && <MoneyCalculatorClient embedded />}
      {tool === 'title-analyzer' && <TitleAnalyzerClient embedded />}
      {tool === 'trends' && <PublicTrends locale={lang} embedded />}
      {tool === 'embed' && <LocalizedEmbedSnippet lang={lang} label={toolCopy(lang, 'seo-score').title} />}
      {(tool === 'embed' || tool === 'best-time' || tool === 'generate') && (
        <ToolNextStep lang={lang} slug={tool} />
      )}
      {tool === 'thumbnail-preview' && <LocalThumbnailPreview lang={lang} />}
      {(tool === 'best-time' || tool === 'thumbnail-preview' || tool === 'generate') && (
        <a className="yv-chip inline-flex px-4 py-2 text-sm" href={'/' + tool + '?lang=' + lang + (incoming ? '&' + incoming : '')}>
          {toolText(lang, 'openTool')}
        </a>
      )}
      {tool === 'youtube-title-ideas' && <LocalizedTitleIdeas lang={lang} incoming={incoming} choice={typeof niche === 'string' ? niche : undefined} />}
    </LocalizedToolPage>
  );
}
