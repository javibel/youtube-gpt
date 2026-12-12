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
