'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NextResponse, NextRequest } = require('next/server');
const { load } = require('./route-harness.cjs');

const code = 'abcdef01';
const features = load('lib/features.ts');
const referralCode = load('lib/creator-referral-code.ts');

test('the creator flag leaves every affiliate entry point dormant', async () => {
  assert.equal(features.CREATOR_REFERRALS_ENABLED, true);
  assert.equal(features.AFFILIATES_DORMANT, true);
  const affiliateDashboard = load('app/api/affiliates/dashboard/route.ts', {
    'next/server': { NextResponse }, '@/auth': { auth() { throw Error('Dormant'); } },
    '@/lib/prisma': { prisma: null },
  });
  assert.equal((await affiliateDashboard.GET()).status, 404);
  assert.equal(referralCode.creatorReferralCode(' ABCDEF01 '), code);
  assert.equal(referralCode.creatorReferralCode('a; max-age=1'), undefined);
});

test('the 30-day same-site invitation reaches the verified Google callback', async () => {
  const middleware = load('middleware.ts', {
    'next-auth': () => ({ auth: callback => callback }),
    './auth.config': { authConfig: {} }, '@/lib/demo-data': {}, 'next/server': { NextResponse, NextRequest },
  }).default;
  for (const path of ['/extension', '/signup']) {
    const request = new NextRequest(`https://synthetic.invalid${path}?ref=${code}`);
    const response = middleware(request);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.cookies.get('ytv_ref').value, code);
    assert.equal(response.cookies.get('ytv_ref').maxAge, 2592000);
    assert.equal(response.cookies.get('ytv_ref').sameSite, 'lax');
    assert.equal(response.cookies.get('ytv_ref').httpOnly, true);
    assert.equal(response.cookies.get('ytv_ref').secure, true);
  }
  const invitation = middleware(new NextRequest(`https://synthetic.invalid/extension?ref=${code}`));
  const login = middleware(new NextRequest('https://synthetic.invalid/dashboard?invite=1'));
  assert.equal(login.headers.get('location'), 'https://synthetic.invalid/login?invite=1');
  const cookieJar = new NextRequest('https://synthetic.invalid/api/auth/callback/google', {
    headers: { cookie: `ytv_ref=${invitation.cookies.get('ytv_ref').value}; ytubviral_lang=hi; ytv_aff=dormant` },
  }).cookies;
  let created, committed = false;
  const tx = {
    user: {
      async createMany({ data }) { created = data; },
      async findUniqueOrThrow() { return { id: 'guest' }; },
    },
  };
  const auth = load('auth.ts', {
    'next-auth': options => ({ handlers: options.callbacks }),
    'next-auth/jwt': {}, 'next-auth/providers/credentials': options => options,
    'next-auth/providers/google': options => options,
    './auth.config': { authConfig: {} }, bcryptjs: {},
    'next/headers': { cookies: async () => cookieJar, headers: async () => new Headers({ 'Accept-Language': 'es-AR' }) },
    '@/lib/prisma': { prisma: {
      user: { async findUnique() { return null; } },
      async $transaction(callback) { const result = await callback(tx); committed = true; return result; },
    } },
    '@/lib/admin-email': {}, '@/lib/admin-totp-consumption': {}, '@/lib/rate-limit-db': {}, '@/lib/totp-account': {},
    './lib/migration/local-auth-redirect.cjs': {},
    '@/lib/creator-referrals': {
      async verifyGoogleCreatorAccount(transaction, id) { assert.equal(transaction, tx); assert.equal(id, 'guest'); assert(!committed); },
    },
  });
  const identity = { email: 'Guest@Example.invalid' }, account = { provider: 'google' };
  assert.equal(await auth.handlers.signIn({ user: identity, account, profile: { email_verified: false } }), false);
  assert.equal(created, undefined);
  assert.equal(await auth.handlers.signIn({ user: identity, account, profile: { email_verified: true } }), true);
  assert.equal(committed, true);
  assert.equal(identity.id, 'guest');
  assert.equal(created.lang, 'hi');
  assert.equal(created.referredBy, code);
  assert.equal(created.referredByCode, undefined);
});
