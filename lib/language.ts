export const LANGUAGES = ['en', 'es', 'pt', 'hi', 'id', 'fr', 'de'] as const;
export type Lang = typeof LANGUAGES[number];

export const DEFAULT_LANG: Lang = 'en';
export const LANG_COOKIE = 'ytubviral_lang';
export const LANG_HEADER = 'x-ytv-render-language';
export const LANG_MAX_AGE = 365 * 24 * 60 * 60;

export const LANGUAGE_NAMES: Record<Lang, string> = {
  en: 'English', es: 'Español', pt: 'Português (Brasil)', hi: 'हिन्दी',
  id: 'Bahasa Indonesia', fr: 'Français', de: 'Deutsch',
};

const spanishCountries = new Set('AR BO CL CO CR CU DO EC ES GQ GT HN MX NI PA PE PR PY SV UY VE'.split(' '));
const countryLanguages: Readonly<Record<string, Lang>> = {
  BR: 'pt', ID: 'id', FR: 'fr', DE: 'de', AT: 'de',
};

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && LANGUAGES.some(lang => lang === value);
}

export function asLang(value: unknown): Lang {
  return isLang(value) ? value : DEFAULT_LANG;
}

export function legacyLang(value: unknown): 'es' | 'en' {
  return value === 'es' ? 'es' : 'en';
}

export function languageForCountry(country?: string | null): Lang {
  const code = country?.trim().toUpperCase() ?? '';
  if (spanishCountries.has(code)) return 'es';
  return Object.hasOwn(countryLanguages, code) ? countryLanguages[code] : DEFAULT_LANG;
}

export function detectLanguage(cookie?: string | null, acceptLanguage?: string | null, country?: string | null): Lang {
  if (isLang(cookie)) return cookie;
  let best: Lang | undefined;
  let bestQuality = 0;
  for (const candidate of (acceptLanguage ?? '').split(',')) {
    const [tag, ...params] = candidate.trim().toLowerCase().split(';');
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/.test(tag)) continue;
    const lang = tag.split('-')[0];
    const quality = Number(params.find(param => /^\s*q=/.test(param))?.split('=')[1] ?? '1');
    if (isLang(lang) && quality > bestQuality && quality <= 1) {
      best = lang;
      bestQuality = quality;
    }
  }
  return best ?? languageForCountry(country);
}

export function requestLanguage(headers: Headers, cookie?: string | null): Lang {
  return detectLanguage(cookie, headers.get('accept-language'), headers.get('x-vercel-ip-country'));
}