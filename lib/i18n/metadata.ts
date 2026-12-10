import type { Metadata } from 'next';
import { LANGUAGES, type Lang } from '@/lib/language';
import type { MessageKey } from './en';
import { t } from './index';

const base = 'https://ytubviral.com';
const tags: Record<Lang, string> = { en: 'en', es: 'es', pt: 'pt-BR', hi: 'hi', id: 'id', fr: 'fr', de: 'de' };

export function localizedMetadata(path: string, locale: Lang, title: MessageKey, description: MessageKey): Metadata {
  return {
    title: t(locale, title),
    description: t(locale, description),
    alternates: {
      canonical: `${base}${path}?lang=${locale}`,
      languages: {
        ...Object.fromEntries(LANGUAGES.map(lang => [tags[lang], `${base}${path}?lang=${lang}`])),
        'x-default': `${base}${path}`,
      },
    },
  };
}