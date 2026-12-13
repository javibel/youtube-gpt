'use client';

import { t } from '@/lib/i18n';
import { toolCopy, toolText } from '@/lib/i18n/tools';
import type { Lang } from '@/lib/language';
import { createContext, useContext } from 'react';
import { CHROME_STORE, toolCampaign, toolPath, type ToolSlug } from '@/lib/tool-routes';

const Campaign = createContext<string | null>(null);

export function ToolCampaign({ value, children }: { value: string; children: React.ReactNode }) {
  return <Campaign.Provider value={value}>{children}</Campaign.Provider>;
}

const messages = {
  en: {
    seo: 'Check your own video and generate new titles with a free account.',
    titles: 'Want better alternatives? Generate titles with a free account.',
    preview: 'Generate titles to match your thumbnail with a free account. Use the extension to check video SEO on YouTube.',
    channel: 'Create a free account to analyze how your channel is performing.',
    ctr: 'Compare videos with similar traffic sources. Try a different title with a free account.',
    low: 'Review your title and check that the thumbnail is readable on a phone.',
  },
  es: {
    seo: 'Revisa tu propio vídeo y genera nuevos títulos con una cuenta gratuita.',
    titles: '¿Quieres alternativas mejores? Genera títulos con una cuenta gratuita.',
    preview: 'Genera títulos que encajen con tu miniatura con una cuenta gratuita. Con la extensión puedes revisar el SEO de los vídeos en YouTube.',
    channel: 'Crea una cuenta gratuita para analizar el rendimiento de tu canal.',
    ctr: 'Compara vídeos con fuentes de tráfico similares. Prueba otro título con una cuenta gratuita.',
    low: 'Revisa el título y comprueba que la miniatura se entienda en el móvil.',
  },
  pt: {
    seo: 'Analise seu vídeo e gere novos títulos com uma conta gratuita.',
    titles: 'Quer alternativas melhores? Gere títulos com uma conta gratuita.',
    preview: 'Crie títulos que combinem com a thumbnail com uma conta gratuita. Use a extensão para analisar o SEO dos vídeos no YouTube.',
    channel: 'Crie uma conta gratuita para analisar o desempenho do seu canal.',
    ctr: 'Compare vídeos com fontes de tráfego semelhantes. Experimente outro título com uma conta gratuita.',
    low: 'Revise o título e confira se a thumbnail fica legível no celular.',
  },
  hi: {
    seo: 'अपना वीडियो जाँचें और मुफ़्त खाते से नए टाइटल बनाएँ।',
    titles: 'बेहतर विकल्प चाहिए? मुफ़्त खाते से टाइटल बनाएँ।',
    preview: 'मुफ़्त खाते से थंबनेल से मेल खाने वाले टाइटल बनाएँ। एक्सटेंशन से YouTube पर वीडियो का SEO जाँचें।',
    channel: 'अपने चैनल के प्रदर्शन का विश्लेषण करने के लिए मुफ़्त खाता बनाएँ।',
    ctr: 'समान ट्रैफ़िक स्रोतों वाले वीडियो की तुलना करें। मुफ़्त खाते से दूसरा टाइटल आज़माएँ।',
    low: 'टाइटल की समीक्षा करें और देखें कि मोबाइल पर थंबनेल साफ़ दिखता है या नहीं।',
  },
  id: {
    seo: 'Periksa video Anda dan buat judul baru dengan akun gratis.',
    titles: 'Ingin pilihan yang lebih baik? Buat judul dengan akun gratis.',
    preview: 'Buat judul yang cocok dengan thumbnail menggunakan akun gratis. Gunakan ekstensi untuk memeriksa SEO video di YouTube.',
    channel: 'Buat akun gratis untuk menganalisis performa channel Anda.',
    ctr: 'Bandingkan video dengan sumber traffic serupa. Coba judul lain dengan akun gratis.',
    low: 'Tinjau judul dan pastikan thumbnail mudah dibaca di ponsel.',
  },
  fr: {
    seo: 'Analysez votre vidéo et créez de nouveaux titres avec un compte gratuit.',
    titles: 'Vous cherchez de meilleures idées ? Générez des titres avec un compte gratuit.',
    preview: 'Créez des titres adaptés à votre miniature avec un compte gratuit. L’extension permet de vérifier le SEO des vidéos sur YouTube.',
    channel: 'Créez un compte gratuit pour analyser les performances de votre chaîne.',
    ctr: 'Comparez des vidéos aux sources de trafic similaires. Essayez un autre titre avec un compte gratuit.',
    low: 'Revoyez le titre et vérifiez que la miniature est lisible sur mobile.',
  },
  de: {
    seo: 'Prüfe dein Video und erstelle mit einem kostenlosen Konto neue Titel.',
    titles: 'Suchst du bessere Alternativen? Erstelle Titel mit einem kostenlosen Konto.',
    preview: 'Erstelle mit einem kostenlosen Konto passende Titel für dein Thumbnail. Mit der Erweiterung prüfst du die Video-SEO direkt auf YouTube.',
    channel: 'Erstelle ein kostenloses Konto, um die Leistung deines Kanals zu analysieren.',
    ctr: 'Vergleiche Videos mit ähnlichen Zugriffsquellen. Probiere mit einem kostenlosen Konto einen anderen Titel aus.',
    low: 'Überprüfe den Titel und die Lesbarkeit des Thumbnails auf dem Handy.',
  },
} satisfies Record<Lang, Record<string, string>>;

export default function ToolNextStep({ lang, slug, low = false }: {
  lang: Lang; slug: ToolSlug; low?: boolean;
}) {
  const copy = messages[lang] ?? messages.en;
  const campaign = useContext(Campaign) ?? toolCampaign(lang, slug);
  const preview = slug === 'thumbnail-preview';
  const message = preview ? copy.preview : slug === 'ctr-calculator' ? copy.ctr
    : slug === 'embed' || slug === 'seo-score' ? copy.seo
    : slug === 'engagement-rate-calculator' || slug === 'youtube-money-calculator' || slug === 'best-time'
      ? copy.channel : copy.titles;

  return (
    <aside data-tool-result={slug} className="yv-card space-y-3 p-5 text-sm">
      {low && <>
        <p>{copy.low}</p>
        <div className="flex flex-wrap gap-4">
          {(['title-analyzer', 'thumbnail-preview'] as const).map(tool => (
            <a key={tool} className="underline" href={`${toolPath(lang, tool)}?${campaign}`}>{toolCopy(lang, tool).title}</a>
          ))}
        </div>
      </>}
      <p>{message}</p>
      <div className="flex flex-wrap items-center gap-4">
        <a className="btn-offset px-5 py-3 font-bold" href={`/signup?lang=${lang}&${campaign}`}>{t(lang, 'signup')}</a>
        {preview && <a className="underline" href={`${CHROME_STORE}?${campaign}`}>{toolText(lang, 'install')}</a>}
      </div>
    </aside>
  );
}
