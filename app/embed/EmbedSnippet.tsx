import type { Lang } from '@/lib/language';
import CopyButton from './CopyButton';

const BASE = 'https://ytubviral.com';

// The attribution is part of the snippet so the host page retains the credit.
export function embedSnippet(lang?: Lang, label = 'YouTube SEO Score') {
  const language = lang ? `?lang=${lang}` : '';
  return `<iframe
  src="${BASE}/embed/seo-score${language}"
  title="${label}"
  width="100%"
  height="400"
  style="border:1px solid #222;border-radius:12px"
></iframe>
<p><a href="${BASE}${lang ? `/${lang}` : ''}/seo-score">${label}</a> · <a href="${BASE}">YTubViral</a></p>`;
}

export function LocalizedEmbedSnippet({ lang, label }: { lang: Lang; label: string }) {
  const snippet = embedSnippet(lang, label);
  return (
    <div className="space-y-4">
      <CopyButton snippet={snippet} lang={lang} />
      <pre className="yv-card overflow-x-auto p-4 text-sm"><code>{snippet}</code></pre>
      <iframe src={`/embed/seo-score?lang=${lang}`} title={label} loading="lazy"
        className="w-full rounded-xl border-0" height={400} />
    </div>
  );
}
