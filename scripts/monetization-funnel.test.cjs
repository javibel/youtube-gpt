'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const { load } = require('./migration/route-harness.cjs');
const { harness: generate } = require('./migration/generate-route.test.cjs');
const { reportFunnel, readPayments } = require('./monetization-funnel.cjs');

const user = { id: 'synthetic-owner', email: 'person@example.invalid' };
const ref = 'f07a88fb-e6d3-46f6-8d55-253d079a01ac';

function tracking({ enabled = true, fail = false, paid = false, noSession = false } = {}) {
  const deferred = [], events = [], views = [];
  const record = rows => async ({ data }) => {
    rows.push(data);
    if (fail) throw Error('Synthetic tracking failure');
  };
  const prisma = {
    extensionEvent: { create: record(events) },
    pageView: { create: record(views) },
  };
  const NextResponse = { json(body, init) {
    const res = Response.json(body, init);
    res.cookies = { set() { throw Error('tracking must not set cookies'); }, delete() {} };
    return res;
  } };
  const deps = {
    'next/server': { NextResponse, after: fn => deferred.push(fn) },
    crypto,
    '@/auth': { auth: async () => noSession ? null : { user } },
    '@/lib/prisma': { prisma },
    '@/lib/internal-accounts': { isInternalAccount: () => false },
    '@/lib/rate-limit-db': { rateLimitRequest: async () => true },
    '@/lib/plans': { getUserPlan: async () => paid ? 'business' : 'free' },
    '@/lib/extension-me-native-authorization': {
      authorizeExtensionMe: async req => req.headers.get('authorization') === 'Bearer synthetic' ? {} : null,
      readExtensionMe: async () => ({ userId: user.id, email: user.email }),
    },
  };
  const globals = { process: { env: { MONETIZATION_FUNNEL_ENABLED: enabled === 'unset' ? undefined : enabled ? '1' : '0' } } };
  const funnel = load('lib/monetization-funnel.ts', deps, globals);
  const { POST } = load('app/api/track/route.ts', { ...deps, '@/lib/monetization-funnel': funnel }, globals);
  const post = (body, bearer) => {
    const req = new Request('https://example.invalid/api/track', {
      method: 'POST', headers: { host: 'example.invalid', ...(bearer ? { authorization: 'Bearer synthetic' } : {}) },
      body: JSON.stringify(body),
    });
    req.cookies = { get: () => ({ value: 'a'.repeat(32) }), has: () => true };
    return POST(req);
  };
  return { funnel, post, deferred, events, views };
}

test('explicit off (MONETIZATION_FUNNEL_ENABLED=0) preserves pricing page tracking and ignores new event posts', async () => {
  const h = tracking({ enabled: false });
  assert.equal((await h.post({ path: '/pricing', funnel: { source: 'extension', ref } })).status, 200);
  assert.equal((await h.post({ event: 'upgrade_shown', source: 'web', feature: 'video-tips' })).status, 200);
  assert.equal(h.views.length, 1);
  assert.equal(h.views[0].funnelContext, undefined);
  assert.equal(h.events.length, 0);
});

test('web and extension events use authenticated owners and pricing stores only allowlisted attribution', async () => {
  const h = tracking();
  await h.post({ event: 'upgrade_shown', source: 'web', feature: 'video-tips', userId: 'impostor' });
  await h.post({ event: 'upgrade_clicked', source: 'extension', feature: 'generate', ref }, true);
  await h.post({ event: 'upgrade_clicked', source: 'extension', feature: 'generate', ref });
  await h.post({ event: 'upgrade_clicked', source: 'web', feature: 'private@example.invalid' });
  await h.post({ event: 'quota_reached', source: 'web', feature: 'generate', plan: 'free' });
  await h.post({ path: '/pricing', funnel: { source: 'extension', feature: 'generate', ref, private: 'discard' } });
  assert.deepEqual(h.events.map(e => e.action), ['funnel:upgrade_shown:web:video-tips', 'funnel:upgrade_clicked:extension:generate']);
  assert(h.events.every(e => e.userId === user.id));
  assert.equal(h.events[1].id, 'funnel:upgrade_clicked:' + ref);
  assert.equal(JSON.stringify(h.views[0].funnelContext), JSON.stringify({ origin: 'extension', feature: 'generate', ref, lang: 'en' }));
});

test('anonymous pricing still separates direct from legacy extension UTM traffic', async () => {
  const h = tracking({ noSession: true });
  await h.post({ path: '/pricing' });
  await h.post({ path: '/pricing', funnel: { source: 'extension', medium: 'abtest', ref: 'private' } });
  assert.equal(h.views[0].funnelContext.origin, 'direct');
  assert.equal(h.views[1].funnelContext.feature, 'ab-test');
  assert.equal(h.views[1].userId, undefined);
  assert.equal(h.views[1].funnelContext.ref, undefined);
});

test('database tracking failures do not break checkout intent, pricing or the generation quota response', async () => {
  const h = tracking({ fail: true });
  assert.equal((await h.post({ event: 'checkout_requested', source: 'web', feature: 'checkout' })).status, 200);
  assert.equal((await h.post({ path: '/pricing' })).status, 200);
  const base = await generate({ used: 10 }).run();
  const tracked = await generate({ used: 10, funnel: h.funnel }).run();
  assert.equal(tracked.status, 429);
  assert.deepEqual(tracked, base);
  assert.equal(h.deferred.length, 1);
  await h.deferred[0]();
  assert.equal(h.events.at(-1).action, 'funnel:quota_reached:web:generate:free');
});

test('ordinary rate limits and caller-supplied plans do not produce quota events', async () => {
  const h = tracking({ paid: true });
  const limited = await generate({ hits: 6, funnel: h.funnel }).run();
  assert.equal(limited.status, 429);
  await h.deferred.shift()();
  assert.equal(h.events.length, 0);
  const result = await generate({ used: 10, funnel: h.funnel, extension: { user, isPro: false } }).run();
  assert.equal(result.status, 429);
  await h.deferred.shift()();
  assert.equal(h.events[0].action, 'funnel:quota_reached:extension:generate:business');
});

test('report links an anonymous pricing visit by click ref and keeps paid unknown without an export', async () => {
  const now = new Date('2026-12-07T12:00:00Z');
  const at = minute => new Date(+now - (10 - minute) * 60_000);
  const userId = user.id;
  const events = [
    { id: '1', userId, action: 'funnel:quota_reached:extension:generate:free', createdAt: at(1) },
    { id: '2', userId, action: 'funnel:upgrade_shown:extension:generate', createdAt: at(2) },
    { id: 'funnel:upgrade_clicked:' + ref, userId, action: 'funnel:upgrade_clicked:extension:generate', createdAt: at(3) },
    { id: '4', userId, action: 'funnel:checkout_requested:web:checkout', createdAt: at(5) },
  ];
  const db = {
    extensionEvent: { findMany: async query => {
      assert.equal(query.where.createdAt.gte.toISOString(), '2026-12-05T12:00:00.000Z');
      return events;
    } },
    pageView: { findMany: async ({ where }) => {
      assert.deepEqual([where.path, where.internal], ['/pricing', false]);
      return [
        { userId: null, funnelContext: { origin: 'extension', feature: 'generate', ref }, createdAt: at(4) },
        { userId: 'different-account', funnelContext: { origin: 'extension', feature: 'generate', ref }, createdAt: at(5) },
        { userId: null, funnelContext: { origin: 'person@example.invalid', feature: 'private' }, createdAt: at(6) },
      ];
    } },
    checkoutAttempt: { findMany: async () => [{ userId, state: 'complete', createdAt: at(6) }] },
  };
  const bare = await reportFunnel(db, 2, { now });
  assert.equal(bare.paidUsers, null);
  assert.equal(bare.checkoutRequestedUsers, 1);
  assert.equal(bare.bySurfaceAndFeature['extension:generate'].clickedThenPricingUsers, 1);
  assert.equal(bare.bySurfaceAndFeature['extension:generate'].pricingThenCheckoutAdmittedUsers, 1);
  assert.equal(bare.pricing['extension:generate'].anonymousViews, 1);
  const payments = readPayments([{ userId, paidAt: at(7).toISOString(), amountPaidMinor: 999 }]);
  assert.throws(() => readPayments([{ userId, paidAt: at(7).toISOString(), amountPaidMinor: 0 }]));
  const full = await reportFunnel(db, 2, { now, payments });
  assert.equal(full.checkoutAdmittedThenPaidUsers, 1);
  assert.equal(full.bySurfaceAndFeature['extension:generate'].paidAfterAttributedAdmissionUsers, 1);
  assert.equal(full.bySurfaceAndFeature['extension:generate'].quotaThroughPaymentUsers, 1);
  assert(!JSON.stringify(full).includes(userId));
  assert(!JSON.stringify(full).includes(ref));
  assert(!JSON.stringify(full).includes('person@example.invalid'));
});

test('tracking is on by default when the variable is unset', async () => {
  const h = tracking({ enabled: 'unset' });
  await h.post({ event: 'upgrade_shown', source: 'web', feature: 'video-tips' });
  assert.equal(h.events.length, 1);
});
