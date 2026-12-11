'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../../chrome-extension');
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalog = locale => json('_locales/' + locale + '/messages.json');
const locales = ['de', 'en', 'es', 'fr', 'hi', 'id', 'pt_BR'];

test('Chrome 2.16.0 includes all seven catalogs with the same keys and valid store metadata', () => {
  const manifest = json('manifest.json');
  assert.equal(manifest.version, '2.16.0');
  assert.equal(manifest.default_locale, 'en');
  assert.deepEqual(fs.readdirSync(path.join(root, '_locales')).sort(), locales);
  const keys = Object.keys(catalog('en')).sort();
  for (const locale of locales) {
    const copy = catalog(locale);
    assert.deepEqual(Object.keys(copy).sort(), keys, locale);
    assert.ok(Object.values(copy).every(entry => entry.message.trim()), locale);
    assert.ok(copy.appName.message.length <= 75, locale);
    assert.ok(copy.appDesc.message.length <= 132, locale);
  }
});

test('account locale wins over Chrome locale and web links preserve tracking and anchors', async () => {
  const runtime = vm.runInNewContext(fs.readFileSync(path.join(root, 'localization.js'), 'utf8') + '\nextensionLocale', {
    URL, chrome: {
      i18n: { getUILanguage: () => 'de', getMessage: () => 'Deutscher Text' },
      runtime: { getURL: local => 'chrome-extension://fixture/' + local },
    },
    fetch: async url => {
      const match = /^chrome-extension:\/\/fixture\/_locales\/([A-Za-z_]+)\/messages\.json$/.exec(url);
      assert.ok(match);
      return { ok: true, json: async () => catalog(match[1]) };
    },
  });
  assert.equal(runtime.browser(), 'de');
  runtime.activate(await runtime.catalogs('pt'));
  assert.equal(runtime.text('subscribers', 'Subscribers'), 'Inscritos');
  assert.equal(runtime.fromCopy('Generar', 'Generate'), 'Gerar');
  assert.equal(runtime.fromCopy('Desconocido', 'Untranslated fallback'), 'Untranslated fallback');
  const href = new URL(runtime.webUrl('/dashboard?invite=1#invite-creator'));
  assert.equal(href.searchParams.get('lang'), 'pt');
  assert.equal(href.searchParams.get('invite'), '1');
  assert.equal(href.hash, '#invite-creator');
});

test('service worker selects account language, accepts a supported manual choice and keeps the legacy API locale', async () => {
  const state = { ytv_user: { lang: 'hi' } };
  const context = vm.createContext({ URL, chrome: {
    i18n: { getUILanguage: () => 'de' },
    runtime: { onMessage: { addListener() {} }, getURL: local => 'chrome-extension://fixture/' + local },
    storage: { onChanged: { addListener() {} }, local: {
      get: (name, callback) => callback({ [name]: state[name] }),
      async set(value) { Object.assign(state, value); },
    } },
  }, fetch: async url => ({ ok: true, json: async () => catalog(url.split('/').at(-2)) }) });
  vm.runInContext(fs.readFileSync(path.join(root, 'localization.js'), 'utf8'), context);
  const dispatch = vm.runInContext(fs.readFileSync(path.join(root, 'background.js'), 'utf8') + '\nhandleMessage', context);
  const before = await dispatch({ type: 'GET_LANG' });
  assert.equal(before.locale, 'hi');
  assert.equal(before.lang, 'en');
  assert.match(before.messages.language, /भाषा/);
  assert.equal((await dispatch({ type: 'SET_LANG', lang: '../' })).ok, false);
  assert.equal((await dispatch({ type: 'SET_LANG', lang: 'fr' })).ok, true);
  const after = await dispatch({ type: 'GET_LANG' });
  assert.equal(after.locale, 'fr');
  assert.equal(after.messages.language, 'Langue');
});
