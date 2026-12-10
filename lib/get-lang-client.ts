import { DEFAULT_LANG, isLang, LANG_COOKIE, LANG_MAX_AGE, type Lang } from '@/lib/language';

export function getLangClient(): Lang {
  if (typeof document === 'undefined') return DEFAULT_LANG;
  const value = document.cookie.match(/(?:^|;\s*)ytubviral_lang=([^;]+)/)?.[1];
  if (isLang(value)) return value;
  const rendered = document.documentElement.lang;
  if (rendered === 'pt-BR') return 'pt';
  if (isLang(rendered)) return rendered;
  try {
    const stored = localStorage.getItem(LANG_COOKIE);
    if (isLang(stored)) return stored;
  } catch {}
  return DEFAULT_LANG;
}

export function setLangClient(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang};path=/;max-age=${LANG_MAX_AGE};samesite=lax${location.protocol === 'https:' ? ';secure' : ''}`;
  try { localStorage.setItem(LANG_COOKIE, lang); } catch {}
}