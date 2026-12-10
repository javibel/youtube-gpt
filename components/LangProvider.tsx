'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { DEFAULT_LANG, legacyLang, type Lang } from '@/lib/language';
import { setLangClient } from '@/lib/get-lang-client';

const LangContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({
  lang: DEFAULT_LANG, setLang: () => {},
});

export function LangProvider({ lang: initialLang, children }: { lang: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState(initialLang);
  const setLang = useCallback((value: Lang) => {
    setLangClient(value);
    document.documentElement.lang = value === 'pt' ? 'pt-BR' : value;
    setLangState(value);
  }, []);
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLocale(): Lang {
  return useContext(LangContext).lang;
}

/** Bilingual pages receive English until they adopt dictionaries. */
export function useLang(): 'es' | 'en' {
  return legacyLang(useLocale());
}

export function useSetLang(): (lang: Lang) => void {
  return useContext(LangContext).setLang;
}