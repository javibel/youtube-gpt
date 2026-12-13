'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NextRequest, NextResponse } = require('next/server');
const { load } = require('./route-harness.cjs');

const params = new URLSearchParams('utm_source=youtube&utm_medium=shorts&utm_campaign=launch&utm_content=a%2Bb');
const react = { useEffect: fn => fn(), useRef: current => ({ current }) };

for (const path of ['/es/title-analyzer', '/title-analyzer', '/ctr-calculator']) {
  test(path + ' sends the Short ID and persists it in the page view', async () => {
    let payload, row;
    load('components/PageViewTracker.tsx', {
      react, 'next/navigation': { usePathname: () => path, useSearchParams: () => params },
      '@/lib/monetization-funnel-client': load('lib/monetization-funnel-client.ts'),
    }, {
      document: { referrer: '' },
      fetch: async (url, init) => { assert.equal(url, '/api/track'); payload = JSON.parse(init.body); },
    }).default();
    assert.equal(payload.path, path);
    const { POST } = load('app/api/track/route.ts', {
      'next/server': { NextResponse }, crypto: require('node:crypto'),
      '@/lib/extension-me-native-authorization': {},
      '@/lib/rate-limit-db': { rateLimitRequest: async () => true },
      '@/lib/internal-accounts': { isInternalAccount: () => false },
      '@/auth': { auth: async () => null },
      '@/lib/prisma': { prisma: { pageView: { create: async ({ data }) => { row = data; } } } },
    });
    payload.funnel.untrusted = 'discard';
    await POST(new NextRequest('https://synthetic.invalid/api/track', {
      method: 'POST', body: JSON.stringify(payload),
    }));
    assert.equal(row.path, path);
    assert.deepEqual({ ...row.funnelContext }, { source: 'youtube', medium: 'shorts',
      campaign: 'launch', content: 'a+b', lang: path.startsWith('/es/') ? 'es' : 'en' });
  });
}

test('consented first touch keeps the original Short across visits', () => {
  const document = { cookie: '' };
  const window = { location: { pathname: '/es/title-analyzer' }, addEventListener() {} };
  let consent = false;
  const query = new URLSearchParams(params);
  const capture = load('components/UTMCapture.tsx', {
    react, 'next/navigation': { useSearchParams: () => query },
    '@/components/CookieConsent': { hasTrackingConsent: () => consent },
  }, { document, window }).default;
  capture();
  assert.equal(document.cookie, '');
  consent = true;
  capture();
  query.set('utm_content', 'later');
  window.location.pathname = '/signup';
  capture();
  const touch = JSON.parse(decodeURIComponent(document.cookie.split(';')[0].split('=')[1]));
  const { firstTouchLanding } = load('lib/first-touch.ts');
  assert.equal(firstTouchLanding(touch), '/es/title-analyzer?utm_content=a%2Bb');
  assert.equal(firstTouchLanding({ source: 'old' }), undefined);
});
