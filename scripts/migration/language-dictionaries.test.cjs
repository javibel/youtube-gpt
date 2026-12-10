'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./route-harness.cjs');
const { LANGUAGES } = require('../../lib/language.ts');
const { dictionaries, t } = load('lib/i18n/index.ts');
const { localizedMetadata } = load('lib/i18n/metadata.ts', { './index': { t } });

test('all seven web dictionaries contain every English key and interpolation', () => {
  const keys = Object.keys(dictionaries.en).sort();
  const tokens = value => Array.from(value.matchAll(/\{(\w+)\}/g), match => match[1]).sort();
  for (const lang of LANGUAGES) {
    assert.deepEqual(Object.keys(dictionaries[lang]).sort(), keys, lang);
    for (const key of keys) {
      assert.ok(dictionaries[lang][key].trim(), lang + ':' + key);
      assert.deepEqual(tokens(dictionaries[lang][key]), tokens(dictionaries.en[key]), lang + ':' + key);
    }
  }
  assert.equal(t('xx', 'verify'), 'Verify your email');
  assert.match(t('hi', 'founderSeats', { left: 3, total: 20 }), /20.*3/);
});

test('hreflang variants use a fixed, self-canonical URL for each edition', () => {
  for (const lang of LANGUAGES) {
    const { alternates } = localizedMetadata('/extension', lang, 'extTitle', 'extDescription');
    assert.equal(alternates.canonical, 'https://ytubviral.com/extension?lang=' + lang);
    assert.equal(alternates.languages['pt-BR'], 'https://ytubviral.com/extension?lang=pt');
    assert.equal(Object.keys(alternates.languages).length, 8);
  }
});