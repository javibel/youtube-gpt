'use strict';

const extensionLocale = (() => {
  const locales = Object.freeze({ en: 'en', es: 'es', pt: 'pt_BR', hi: 'hi', id: 'id', fr: 'fr', de: 'de' });
  let active = browser();
  let selected = {};
  let english = {};

  function normalize(value) {
    const language = typeof value === 'string' ? value.toLowerCase().split(/[-_]/)[0] : '';
    return Object.hasOwn(locales, language) ? language : undefined;
  }

  function browser() {
    return normalize(chrome.i18n?.getUILanguage?.() || globalThis.navigator?.language) || 'en';
  }

  const cache = new Map();
  let byEnglish = new Map();
  function read(locale) {
    if (!cache.has(locale)) {
      const file = chrome.runtime.getURL('_locales/' + locales[locale] + '/messages.json');
      const pending = fetch(file).then(response => {
        if (!response.ok) throw Error('Locale catalog unavailable');
        return response.json();
      }).then(data => Object.fromEntries(Object.entries(data).map(([key, entry]) => [key, entry.message])))
        .catch(() => { cache.delete(locale); return {}; });
      cache.set(locale, pending);
    }
    return cache.get(locale);
  }

  async function catalogs(locale) {
    const [messages, defaults] = await Promise.all([read(locale), read('en')]);
    return { locale, messages, defaults };
  }

  function activate(selection) {
    active = normalize(selection?.locale ?? selection?.lang) || browser();
    selected = selection?.messages ?? {};
    english = selection?.defaults ?? {};
    byEnglish = new Map(Object.entries(english).map(([key, value]) => [value, key]));
    return active;
  }

  function text(key, fallback, substitutions = {}) {
    const browserMessage = active === browser() ? chrome.i18n?.getMessage?.(key) : '';
    const message = selected[key] || browserMessage || english[key] || fallback;
    return message.replace(/\{(\w+)\}/g, (original, name) => String(substitutions[name] ?? original));
  }

  function fromCopy(es, en) {
    const key = byEnglish.get(en);
    return key ? text(key, en) : active === 'es' ? es : en;
  }

  function webUrl(value, lang = active) {
    const url = new URL(value, 'https://ytubviral.com');
    if (url.origin === 'https://ytubviral.com') url.searchParams.set('lang', normalize(lang) || 'en');
    return url.href;
  }

  return Object.freeze({ normalize, browser, catalogs, activate, fromCopy, text, webUrl });
})();