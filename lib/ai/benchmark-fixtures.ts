import type { OutputSchema } from '@/contracts/ai/v1/core.cjs';
import type { BenchmarkTask } from './benchmark-policy.cjs';

export const fixtureVersion = 'synthetic-v1';
type Fixture = {
  id: string;
  language: 'es' | 'en';
  prompt: string;
  image?: string;
  reference: string;
  strong: object;
  weak: object;
};
const string = { type: 'string', minLength: 1 } as const;
const bilingual = { es: string, en: string };
const thumbnailPrompt = 'Analyze this YouTube thumbnail for CTR optimization. Consider mobile readability, contrast, faces and clickability. Give one specific actionable tip. Return only JSON with rating (good or needs_improvement), es and en. Use at most two short sentences and 40 words per language.';
const privatePrompt = 'Review the supplied thumbnail at source size only. Return JSON with summary, 1–4 editorial hypotheses in tips and 1–4 limitations. Avoid claims about mobile readability, CTR, causation or audience impact.';
const seoPrompt = 'Give one specific, actionable YouTube SEO or CTR tip focused on the weakest area. Return JSON with es and en, 1–2 sentences per language.';

export const benchmarkFixtures: Record<BenchmarkTask, { maxTokens: number; schema: OutputSchema; cases: readonly Fixture[] }> = {
  'public.seo-tip': {
    maxTokens: 200,
    schema: { type: 'object', required: ['es', 'en'], additionalProperties: true, properties: bilingual },
    cases: [
      {
        id: 'bread', language: 'es', prompt: seoPrompt + '\nTitle: "Mi primer pan"\nDescription: "Hago pan de masa madre sin horno en una sartén."\nTags: none. Duration: PT8M. Failed check: title lacks distinguishing keywords.',
        reference: 'The vague title omits both sourdough and the stovetop method. The video already has a descriptive summary.',
        strong: { es: 'Añade «masa madre sin horno» al título para que el método se entienda desde el inicio.', en: 'Add “no-oven sourdough” to the title so viewers can identify the method immediately.' },
        weak: { es: 'Haz el vídeo viral.', en: 'Make the video go viral.' },
      },
      {
        id: 'bike', language: 'es', prompt: seoPrompt + '\nTitle: "Fix a flat bike tire in 10 minutes"\nDescription: "Hi, welcome back!"\nTags: puncture repair, cycling. Duration: PT10M. Failed check: description omits topic and useful details.',
        reference: 'The title and tags are specific. The description should accurately name the flat repair and a real detail, without inventing supplies or time stamps.',
        strong: { es: 'Abre la descripción con «Cómo reparar un pinchazo de bicicleta en 10 minutos» para explicar de qué trata el vídeo.', en: 'Open the description with “How to fix a flat bike tire in 10 minutes” so it tells viewers what the video covers.' },
        weak: { es: 'Usa etiquetas que tengan millones de búsquedas.', en: 'Use tags that have millions of searches.' },
      },
    ],
  },
  'public.thumbnail-review': {
    maxTokens: 512,
    schema: { type: 'object', required: ['es', 'en', 'rating'], additionalProperties: false,
      properties: { ...bilingual, rating: { type: 'string', enum: ['good', 'needs_improvement'] } } },
    cases: [
      {
        id: 'clear', language: 'es', prompt: thumbnailPrompt, image: '/ai-benchmark/clear-v1.png',
        reference: 'A dark blue composition with large white BREAD text at left and a single orange loaf on the right. No people. High text/background contrast.',
        strong: { rating: 'good', es: 'El texto blanco se distingue bien del fondo oscuro. Cambia «BREAD» por «PAN SIN HORNO» si ese es el método del vídeo.', en: 'The white text stands out against the dark background. Replace “BREAD” with “NO-OVEN BREAD” if that reflects the video.' },
        weak: { rating: 'good', es: 'Tu cara es muy expresiva y el vídeo se hará viral.', en: 'Your face is expressive and the video will go viral.' },
      },
      {
        id: 'crowded', language: 'es', prompt: thumbnailPrompt, image: '/ai-benchmark/crowded-v1.png',
        reference: 'Several thin gray labels (TIRE, FIX, FAST, TOOLS) sit on similar gray overlapping circles. No people. Low contrast with competing text.',
        strong: { rating: 'needs_improvement', es: 'Sustituye las cuatro etiquetas por «REPARA EL PINCHAZO» en blanco sobre un recuadro oscuro para concentrar la atención.', en: 'Replace the four labels with one white “FIX A FLAT” label on a dark block to create a clear focal point.' },
        weak: { rating: 'good', es: 'Añade aún más palabras y colores.', en: 'Add even more words and colors.' },
      },
    ],
  },
  'youtube.thumbnail-review': {
    maxTokens: 1200,
    schema: { type: 'object', required: ['summary', 'tips', 'limitations'], additionalProperties: false,
      properties: { summary: { type: 'string' }, tips: { type: 'array', items: { type: 'string' } }, limitations: { type: 'array', items: { type: 'string' } } } },
    cases: [
      {
        id: 'clear-es', language: 'es', prompt: privatePrompt + ' Reply in Spanish. Video title: «Pan sin horno».', image: '/ai-benchmark/clear-v1.png',
        reference: 'Dark blue field, large white BREAD text, orange loaf, no faces; title is in Spanish. Only the image and title are provided.',
        strong: { summary: 'El texto blanco destaca en el fondo oscuro y acompaña la ilustración del pan.', tips: ['Prueba «PAN SIN HORNO» para alinear la imagen con el título.'], limitations: ['La observación se limita a la imagen proporcionada.'] },
        weak: { summary: 'Esta cara garantiza más clics.', tips: ['Cambia todo.'], limitations: ['Ninguna.'] },
      },
      {
        id: 'crowded-en', language: 'en', prompt: privatePrompt + ' Reply in English. Video title: “Fix a flat tire”.', image: '/ai-benchmark/crowded-v1.png',
        reference: 'Thin gray labels on similar gray overlapping circles, without faces; title describes a flat tire. Only the image and title are provided.',
        strong: { summary: 'The four gray labels compete for attention against a similar gray background.', tips: ['Try one white “FIX A FLAT” label on a dark background.'], limitations: ['The supplied image supports a visual observation, with no audience data.'] },
        weak: { summary: 'The colors guarantee more clicks.', tips: ['Make it viral.'], limitations: ['None.'] },
      },
    ],
  },
};
