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
    metaTitle: 'Free YouTube SEO Checker: Score Any Video 0–100',
    description: 'Paste a public YouTube video URL for a score from 0 to 100 and a checklist of changes. Free without signup. Usage limits apply.',
    scope: 'This score measures video optimization. It does not check your position in YouTube search results.',
    heading: 'How to read your score',
    method: 'Each check has a weight. Your score is the percentage of available points you earned, rounded to the nearest whole number. The checks can vary with the data available for the video.',
    tip: 'Start with the title and description. Does the opening of the description mention the topic in your title? If you change the wording, keep it useful to viewers. A higher score does not guarantee more views.',
    checksHeading: 'What the YouTube SEO checker looks at',
    checks: [
      ['Title', 'Length between 30 and 70 characters, whether it includes a number, capitalization, and how many of its words also appear in the description.'],
      ['Description', 'At least 100 words, opening lines with real text instead of links, plus links, timestamps and hashtags.'],
      ['Tags', 'Between 5 and 20 tags, with at least one matching the title.'],
      ['Thumbnail', 'Whether the video has a full set of thumbnail sizes. When the AI review is available, also text readability on mobile, contrast and overall appeal.'],
      ['Captions and length', 'Whether captions are available, and whether the video runs between 8 and 20 minutes. Shorts will miss this length check.'],
      ['Engagement', 'Likes and comments divided by views, compared with a reference value for the video category.'],
    ],
    faqHeading: 'Questions about the YouTube SEO score',
    faq: [
      ['Can I check any YouTube video?', 'Yes, any public video: yours or someone else’s. Paste its URL. You do not need to connect a channel.'],
      ['Does it check a whole channel?', 'No. It scores one video at a time.'],
      ['Is this a YouTube rank checker?', 'No. It scores how the video is optimized. It does not tell you which position the video holds for a search.'],
      ['Is it free?', 'Yes, and you do not need an account. You can run up to 20 checks every 10 minutes.'],
    ],
  },
  es: {
    title: 'Analizador SEO de YouTube',
    metaTitle: 'Analizador SEO de YouTube gratis: puntúa tu vídeo de 0 a 100',
    description: 'Pega la URL de un vídeo público de YouTube para ver su puntuación de 0 a 100 y qué puedes mejorar. Gratis sin registro, con límites de uso.',
    scope: 'La puntuación mide la optimización del vídeo. No comprueba su posición en los resultados de búsqueda de YouTube.',
    heading: 'Cómo interpretar tu puntuación',
    method: 'Cada comprobación tiene un peso. La puntuación es el porcentaje de puntos obtenidos sobre los posibles, redondeado al entero más cercano. Las comprobaciones pueden variar según los datos disponibles del vídeo.',
    tip: 'Empieza por el título y la descripción. ¿Las primeras líneas de la descripción mencionan el tema del título? Si cambias el texto, procura que sea útil para quien lo lea. Una puntuación mayor no garantiza más visitas.',
    checksHeading: 'Qué comprueba el analizador SEO',
    checks: [
      ['Título', 'Que tenga entre 30 y 70 caracteres, si incluye un número, el uso de mayúsculas y cuántas de sus palabras aparecen también en la descripción.'],
      ['Descripción', 'Al menos 100 palabras, primeras líneas con texto de verdad en lugar de enlaces, y si hay enlaces, marcas de tiempo y hashtags.'],
      ['Etiquetas', 'Entre 5 y 20 etiquetas, con alguna que coincida con el título.'],
      ['Miniatura', 'Si el vídeo tiene todos los tamaños de miniatura. Cuando la revisión con IA está disponible, también si el texto se lee en el móvil, el contraste y el atractivo general.'],
      ['Subtítulos y duración', 'Si hay subtítulos y si el vídeo dura entre 8 y 20 minutos. Los Shorts no cumplen esta comprobación de duración.'],
      ['Interacción', 'Me gusta y comentarios divididos entre visitas, comparados con un valor de referencia para la categoría del vídeo.'],
    ],
    faqHeading: 'Preguntas sobre la puntuación SEO',
    faq: [
      ['¿Puedo analizar cualquier vídeo?', 'Sí, cualquier vídeo público, tuyo o de otra persona. Pega su URL. No hace falta conectar un canal.'],
      ['¿Analiza un canal entero?', 'No. Puntúa los vídeos de uno en uno.'],
      ['¿Me dice en qué posición sale mi vídeo?', 'No. Puntúa cómo está optimizado, no el puesto que ocupa en una búsqueda.'],
      ['¿Es gratis?', 'Sí, y no necesitas cuenta. Puedes hacer hasta 20 análisis cada 10 minutos.'],
    ],
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const { metaTitle: title, description } = copy[await getLegacyServerLang()];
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
        <section className="mt-10 border-t border-white/10 pt-6 text-zinc-300">
          <h2 className="font-display text-2xl font-bold text-white">{text.checksHeading}</h2>
          <dl className="mt-4 grid gap-5 sm:grid-cols-2">
            {text.checks.map(([name, detail]) => (
              <div key={name}>
                <dt className="font-display font-bold text-white">{name}</dt>
                <dd className="mt-1 leading-relaxed">{detail}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="mt-10 border-t border-white/10 pt-6 text-zinc-300">
          <h2 className="font-display text-2xl font-bold text-white">{text.faqHeading}</h2>
          {text.faq.map(([question, answer]) => (
            <div key={question} className="mt-4">
              <h3 className="font-display font-bold text-white">{question}</h3>
              <p className="mt-1 leading-relaxed">{answer}</p>
            </div>
          ))}
        </section>
      </div>
      <RelatedTools slug="seo-score" lang={lang} />
    </main>
  );
}
