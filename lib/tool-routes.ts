import { isLang, LANGUAGES, type Lang } from './language';

export const TOOL_ORIGIN = 'https://ytubviral.com';
export const TOOL_SLUGS = [
  'seo-score', 'youtube-money-calculator', 'youtube-title-ideas',
  'engagement-rate-calculator', 'ctr-calculator',
  'title-analyzer', 'thumbnail-preview', 'best-time', 'trends', 'embed', 'generate',
] as const;

export type ToolSlug = typeof TOOL_SLUGS[number];

export function isToolSlug(value: string): value is ToolSlug {
  return TOOL_SLUGS.some(slug => slug === value);
}

export function toolPath(lang: Lang, slug: ToolSlug) {
  return `/${lang}/${slug}`;
}

export function localizedToolRoute(path: string) {
  const match = /^\/([^/]+)\/([^/]+)\/?$/.exec(path);
  if (!match) return null;
  const [, lang, slug] = match;
  return isLang(lang) && isToolSlug(slug) ? { lang, slug } : null;
}

export function toolAlternates(slug: ToolSlug) {
  return {
    ...Object.fromEntries(LANGUAGES.map(lang => [lang, TOOL_ORIGIN + toolPath(lang, slug)])),
    'x-default': TOOL_ORIGIN + toolPath('en', slug),
  };
}

export const CHROME_STORE = 'https://chromewebstore.google.com/detail/ytubviral-para-youtube/gkjecjfhdmfbhhcemcjdkjkcdbljkcfh';

export function isToolPath(path: string) {
  return !!localizedToolRoute(path) || (path.startsWith('/') && isToolSlug(path.slice(1).replace(/\/$/, '')));
}

export function incomingCampaign(query: Record<string, string | string[] | undefined> = {}) {
  const params = new URLSearchParams();
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
    const raw = query[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value) params.set(key, value);
  }
  return params.toString();
}

export function toolCampaign(lang: Lang, slug: ToolSlug, incoming = '') {
  const params = new URLSearchParams({ utm_source: `tool_${slug}`, utm_campaign: lang });
  new URLSearchParams(incoming).forEach((value, key) => params.set(key, value));
  return params.toString();
}
