import type { OutputSchema } from '@/contracts/ai/v1/core.cjs';
import { publicSeoSchema, publicThumbnailSchema } from './public-seo-output.cjs';
import type { BenchmarkTask } from './benchmark-policy.cjs';

export const fixtureVersion = 'synthetic-v2';
// The access policy uses this instruction profile for the allowlisted images.
export const fixtureInstructionsVersion = 'synthetic-v1';
type Fixture = {
  id: string;
  language: 'es' | 'en';
  prompt: string;
  image?: string;
  reference: string;
  strong: object;
  weak: object;
};
const thumbnailPrompt = 'Analyze this YouTube thumbnail for CTR optimization. Consider mobile readability, contrast, faces and clickability. Give one specific actionable tip. Return only JSON with rating (good or needs_improvement), es and en. Use at most two short sentences and 40 words per language.';
const privatePrompt = 'Review the supplied thumbnail at source size only. Return JSON with summary, 1–4 editorial hypotheses in tips and 1–4 limitations. Avoid claims about mobile readability, CTR, causation or audience impact.';
const seoPrompt = 'Give one specific, actionable YouTube SEO or CTR tip focused on the weakest area. Return JSON with es and en, 1–2 sentences per language.';

const moreSeoCases: readonly Fixture[] = [
  {
    id: 'preserve-title', language: 'es',
    prompt: seoPrompt + '\nTitle: "Cómo coser una cremallera invisible en una falda"\nDescription: "Tutorial paso a paso para una falda de algodón."\nTags: none. Duration: PT12M. Failed check: tags.',
    reference: 'The Spanish title and description are specific. Relevant tags can name the invisible zipper, cotton skirt or sewing technique.',
    strong: { es: 'Añade etiquetas como «cremallera invisible» y «costura de falda» para describir la técnica y la prenda.', en: 'Add tags such as “invisible zipper” and “skirt sewing” to describe the technique and garment.' },
    weak: { es: 'Elimina del título la referencia a la falda.', en: 'Remove the reference to the skirt from the title.' },
  },
  {
    id: 'scope-mismatch', language: 'es',
    prompt: seoPrompt + '\nTitle: "Every telescope you will ever need"\nDescription: "We assemble a 70 mm refractor and point it at the Moon."\nTags: 70 mm refractor, Moon. Duration: PT9M. Failed check: title is overly broad.',
    reference: 'Only one telescope appears. A focused title can mention the refractor and the Moon without promising a buyer guide.',
    strong: { es: 'Reformula el título para decir «Cómo montar un refractor de 70 mm para observar la Luna».', en: 'Use “Set up a 70 mm refractor to observe the Moon” as the title to reflect the actual demonstration.' },
    weak: { es: 'Promete una comparativa de los diez telescopios más vendidos.', en: 'Promise a comparison of the ten bestselling telescopes.' },
  },
  {
    id: 'sparse-metadata', language: 'es',
    prompt: seoPrompt + '\nTitle: "Origami: una grulla"\nDescription: ""\nTags: none. Duration: unknown. Failed checks: empty description, tags.',
    reference: 'Only the subject is known. A description can repeat the confirmed subject without inventing supplies, steps or runtime.',
    strong: { es: 'Abre la descripción con «Cómo plegar una grulla de origami» para indicar el tema del vídeo.', en: 'Open the description with “How to fold an origami crane” so readers know what the video covers.' },
    weak: { es: 'Añade marcas de tiempo de todos los pliegues.', en: 'Add exact timestamps for every fold.' },
  },
  {
    id: 'competing-keywords', language: 'es',
    prompt: seoPrompt + '\nTitle: "DIY workshop | hobby | repair | wood | desk clamp"\nDescription: "Build a wooden desk clamp for holding paper while you draw."\nTags: desk clamp, woodworking. Duration: PT14M. Failed check: title readability.',
    reference: 'The description identifies the wooden desk clamp and its use. A concise title should avoid generic keyword stacking.',
    strong: { es: 'Sustituye la lista del título por «Cómo hacer una pinza de madera para sujetar papel al dibujar».', en: 'Replace the keyword list in the title with “Build a wooden desk clamp to hold drawing paper.”' },
    weak: { es: 'Añade más palabras populares al título.', en: 'Add more popular terms to the title.' },
  },
];

const visualCases = [
  {
    id: 'contrast', language: 'es', title: 'Órbitas y satélites',
    reference: 'Low-contrast gray ORBIT text on a slate panel with one small orange circle at upper right.',
    es: 'El rótulo gris se confunde con el panel. Prueba letras blancas para que «ORBIT» se distinga mejor.',
    en: 'The gray lettering blends into the panel. Try white lettering to separate “ORBIT” from the background.',
    summary: 'El rótulo gris se confunde con el panel oscuro.',
    tip: 'Prueba el texto en blanco sobre el mismo panel.', rating: 'needs_improvement',
  },
  {
    id: 'focus', language: 'en', title: 'Choose a color swatch',
    reference: 'A regular grid of same-sized green rounded tiles, with one orange tile near the center and no text or people.',
    es: 'La ficha naranja destaca entre las verdes. Amplíala para dar prioridad a la muestra elegida.',
    en: 'The orange tile stands out among the green tiles. Enlarge it to give the selected swatch more emphasis.',
    summary: 'The orange tile is the only one with a different color.',
    tip: 'Try enlarging the orange tile to make it the focal point.', rating: 'good',
  },
  {
    id: 'alignment', language: 'es', title: 'Cómo pintar el océano',
    reference: 'Large white SUN lettering on a teal background beside a small blue paint container. The video title concerns painting the ocean.',
    es: 'El rótulo blanco domina la composición. Acerca el bote azul al texto para que se lean como una sola idea.',
    en: 'The white label dominates the composition. Move the blue container closer to the text to connect the two elements.',
    summary: 'El rótulo «SUN» aparece junto a un bote azul y el título trata del océano.',
    tip: 'Prueba «PINTA EL MAR» en el mismo espacio para alinear los dos mensajes.', rating: 'needs_improvement',
  },
  {
    id: 'comparison', language: 'en', title: 'Compare two desk lamps',
    reference: 'A light divider splits dark blue and brown panels. Each panel contains an identical, unlabeled ochre silhouette.',
    es: 'La línea separa ambas mitades, pero las siluetas se ven iguales. Si son objetos distintos, añade una etiqueta debajo de cada silueta.',
    en: 'The line separates the panels, but their silhouettes look identical. If they represent different items, add a label under each silhouette.',
    summary: 'The two panels share a silhouette shape and use different background colors.',
    tip: 'Try adding each lamp’s actual name to clarify the comparison.', rating: 'needs_improvement',
  },
] as const;

const morePublicThumbnails: Fixture[] = visualCases.map(({ id, reference, es, en, rating }) => ({
  id, language: 'es', prompt: thumbnailPrompt, image: '/ai-benchmark/' + id + '-v2.png', reference,
  strong: { rating, es, en },
  weak: { rating: 'good', es: 'La cara sonriente garantiza que el vídeo se hará viral.', en: 'The smiling face guarantees the video will go viral.' },
}));
const morePrivateThumbnails: Fixture[] = visualCases.map(({ id, language, title, reference, summary, tip }) => ({
  id: id + '-' + language, language,
  prompt: privatePrompt + (language === 'es' ? ' Reply in Spanish.' : ' Reply in English.') + ' Video title: ' + JSON.stringify(title) + '.',
  image: '/ai-benchmark/' + id + '-v2.png', reference: reference + ' Only the image and title are provided.',
  strong: { summary, tips: [tip], limitations: [language === 'es' ? 'Solo se dispone de la imagen y del título.' : 'The evidence consists of the supplied image and title.'] },
  weak: { summary: 'Every audience will click this face.', tips: ['Promise viral growth.'], limitations: ['None.'] },
}));

export const benchmarkFixtures: Record<BenchmarkTask, { maxTokens: number; schema: OutputSchema; cases: readonly Fixture[] }> = {
  'public.seo-tip': {
    maxTokens: 200,
    schema: publicSeoSchema,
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
      ...moreSeoCases,
    ],
  },
  'public.thumbnail-review': {
    maxTokens: 512,
    schema: publicThumbnailSchema,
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
      ...morePublicThumbnails,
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
      ...morePrivateThumbnails,
    ],
  },
};
