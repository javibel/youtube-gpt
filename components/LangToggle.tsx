'use client';

import { useLocale, useSetLang } from './LangProvider';
import { isLang, LANGUAGES, LANGUAGE_NAMES } from '@/lib/language';
import { localizedToolRoute, toolPath } from '@/lib/tool-routes';
import { t } from '@/lib/i18n';

export default function LangToggle({ disabled, reload = true, compact = false }: { disabled?: boolean; reload?: boolean; compact?: boolean }) {
  const lang = useLocale();
  const setLang = useSetLang();

  return (
    <select value={lang} disabled={disabled} aria-label={t(lang, 'language')}
      className={`yv-chip ${compact ? 'max-w-[5rem] sm:max-w-[9rem]' : 'max-w-[9rem]'} bg-zinc-900 px-2 py-1 text-[13px]`}
      onChange={event => {
        const selected = event.target.value;
        if (!isLang(selected)) return;
        setLang(selected);
        // Keep attribution and invite parameters on the localized server render.
        const url = new URL(window.location.href);
        if (reload) {
          const tool = localizedToolRoute(url.pathname);
          if (tool) {
            url.pathname = toolPath(selected, tool.slug);
            url.searchParams.delete('lang');
          } else {
            url.searchParams.set('lang', selected);
          }
          window.location.assign(url);
        } else if (url.searchParams.has('lang')) {
          url.searchParams.set('lang', selected);
          window.history.replaceState(window.history.state, '', url);
        }
      }}>
      {LANGUAGES.map(language => (
        <option key={language} value={language} lang={language === 'pt' ? 'pt-BR' : language}>
          {LANGUAGE_NAMES[language]}
        </option>
      ))}
    </select>
  );
}