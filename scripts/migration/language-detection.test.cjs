'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NextRequest, NextResponse } = require('next/server');
const { load } = require('./route-harness.cjs');
const { detectLanguage } = require('../../lib/language.ts');
const { backfill } = require('./backfill-user-lang.cjs');

test('negotiates browser priority, supported regions, country and then English', () => {
  assert.equal(detectLanguage(undefined, 'hi-IN,en;q=0.8', 'IN'), 'hi');
  assert.equal(detectLanguage(undefined, undefined, 'IN'), 'en');
  assert.equal(detectLanguage(undefined, 'es-AR', 'US'), 'es');
  assert.equal(detectLanguage('pt', 'hi-IN', 'ES'), 'pt');
  assert.equal(detectLanguage('unsupported', 'it, de;q=0.3, fr;q=0.9', 'BR'), 'fr');
  assert.equal(detectLanguage(undefined, 'fr;q=0', 'BR'), 'pt');
});

test('first request forwards the rendered language and sets a cookie', () => {
  const middleware = load('middleware.ts', {
    'next-auth': () => ({ auth: fn => fn }),
    './auth.config': { authConfig: {} },
    '@/lib/demo-data': {},
    'next/server': { NextResponse },
  }, { Headers }).default;
  const response = middleware(new NextRequest('https://synthetic.invalid/extension', {
    headers: { 'accept-language': 'hi-IN', 'x-ytv-render-language': 'es' },
  }));
  assert.equal(response.headers.get('x-middleware-request-x-ytv-render-language'), 'hi');
  assert.equal(response.cookies.get('ytubviral_lang').value, 'hi');
  const explicit = middleware(new NextRequest('https://synthetic.invalid/extension?lang=de', {
    headers: { cookie: 'ytubviral_lang=es', 'accept-language': 'hi-IN' },
  }));
  assert.equal(explicit.cookies.get('ytubviral_lang').value, 'de');
});

test('default backfill uses a read-only transaction and excludes Spanish countries', async () => {
  const calls = [];
  const result = await backfill({ async query(sql) {
    calls.push(sql);
    if (sql.startsWith('WITH countries')) {
      assert.match(sql, /NOT EXISTS \(SELECT 1 FROM profile_update_attempts/);
      assert.match(sql, /priority = 1 AND peers = 1/);
      return { rows: [{ id: 'guest', country: 'IN' }, { id: 'explicit', country: 'AR' }] };
    }
    assert.ok(['BEGIN READ ONLY', 'ROLLBACK'].includes(sql));
  } });
  assert.equal(calls.length, 3);
  assert.equal(result.updated, 0);
  assert.deepEqual(result.changes, [{ id: 'guest', country: 'IN', from: 'es', to: 'en' }]);
});