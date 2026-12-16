import type { Metadata } from 'next';
import { PublicSeoScore } from '@/app/seo-score/SeoScoreClient';
import { LangProvider } from '@/components/LangProvider';
import RelatedTools from '@/components/RelatedTools';
import { ToolCampaign } from '@/components/ToolNextStep';
import { getLegacyServerLang } from '@/lib/server-lang';
import { incomingCampaign, toolCampaign } from '@/lib/tool-routes';

const copy = {
  en: {
    title: 'YouTube SEO Checker',
    description: 'Paste a public YouTube video URL for a score from 0 to 100 and a checklist of changes. Free without signup. Usage limits apply.',
    scope: 'This score measures video optimization. It does not check your position in YouTube search results.',
    heading: 'How to read your score',
    method: 'Each check has a weight. Your score is the percentage of available points you earned, rounded to the nearest whole number. The checks can vary with the data available for the video.',
    tip: 'Start with the title and description. Does the opening of the description mention the topic in your title? If you change the wording, keep it useful to viewers. A higher score does not guarantee more views.',
  },
  es: {
    title: 'Analizador SEO de YouTube',
    description: 'Pega la URL de un vídeo público de YouTube para ver su puntuación de 0 a 100 y qué puedes mejorar. Gratis sin registro, con límites de uso.',
    scope: 'La puntuación mide la optimización del vídeo. No comprueba su posición en los resultados de búsqueda de YouTube.',
    heading: 'Cómo interpretar tu puntuación',
    method: 'Cada comprobación tiene un peso. La puntuación es el porcentaje de puntos obtenidos sobre los posibles, redondeado al entero más cercano. Las comprobaciones pueden variar según los datos disponibles del vídeo.',
    tip: 'Empieza por el título y la descripción. ¿Las primeras líneas de la descripción mencionan el tema del título? Si cambias el texto, procura que sea útil para quien lo lea. Una puntuación mayor no garantiza más visitas.',
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = copy[await getLegacyServerLang()];
  const url = 'https://ytubviral.com/features/seo-score';
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', images: [{ url: '/og-seo-score.webp', width: 1200, height: 630 }] },
    twitter: { title, description, card: 'summary_large_image', images: ['/og-seo-score.webp'] },
  };
}

export default async function SeoScoreFeature({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLegacyServerLang();
  const text = copy[lang];
  const campaign = toolCampaign(lang, 'seo-score', incomingCampaign(await searchParams));
  return (
    <main className="min-h-screen text-white" style={{ background: 'var(--ink)' }}>
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-12">
        <h1 className="font-display text-3xl font-bold sm:text-5xl">{text.title}</h1>
        <p className="mt-3 text-zinc-200">{text.description}</p>
        <p className="mt-2 mb-4 text-sm text-zinc-400">{text.scope}</p>
        <LangProvider lang={lang}>
          <ToolCampaign value={campaign}><PublicSeoScore /></ToolCampaign>
        </LangProvider>
        <section className="mt-10 space-y-3 border-t border-white/10 pt-6 leading-relaxed text-zinc-300">
          <h2 className="font-display text-2xl font-bold text-white">{text.heading}</h2>
          <p>{text.method}</p>
          <p>{text.tip}</p>
        </section>
      </div>
      <RelatedTools slug="seo-score" lang={lang} />
    </main>
  );
}
