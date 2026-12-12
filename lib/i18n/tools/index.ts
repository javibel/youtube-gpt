import { asLang } from '@/lib/language';
import type { ToolSlug } from '@/lib/tool-routes';
import en from './en';
import es from './es';
import pt from './pt';
import hi from './hi';
import id from './id';
import fr from './fr';
import de from './de';
import type { ToolDictionary } from './types';

const dictionaries: Record<ReturnType<typeof asLang>, ToolDictionary> = { en, es, pt, hi, id, fr, de };

export function toolCopy(lang: unknown, slug: ToolSlug) {
  return dictionaries[asLang(lang)].pages[slug] ?? en.pages[slug];
}

export type ToolMessage = keyof typeof en.ui;

export function toolText(lang: unknown, key: ToolMessage) {
  return dictionaries[asLang(lang)].ui[key] || en.ui[key];
}
