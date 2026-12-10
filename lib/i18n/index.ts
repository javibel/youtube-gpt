import { asLang, type Lang } from '@/lib/language';
import en, { type Dictionary, type MessageKey } from './en';
import es from './es';
import pt from './pt';
import hi from './hi';
import id from './id';
import fr from './fr';
import de from './de';

export const dictionaries = { en, es, pt, hi, id, fr, de } satisfies Record<Lang, Dictionary>;

export function t(locale: unknown, key: MessageKey, values?: Record<string, string | number>): string {
  const message: string = dictionaries[asLang(locale)][key] || en[key];
  return values ? message.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder)) : message;
}