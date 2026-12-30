'use strict';
const assert = require('node:assert/strict');
const { load } = require('./route-harness.cjs');
const env = { STRIPE_PRO_PRICE_ID: 'price_month', STRIPE_PRO_YEARLY_PRICE_ID: 'price_year', STRIPE_BUSINESS_PRICE_ID: 'price_biz', STRIPE_BUSINESS_YEARLY_PRICE_ID: 'price_bizyear' };
const closed = { '@/lib/payments': { PAYMENTS_OPEN: false } };
const stripe = new Proxy({}, { get() { throw Error('Stripe must not be reached'); } });
(async () => {
  for (const [value, open] of [[undefined, false], ['0', false], ['true', false], ['1', true]])
    assert.equal(load('lib/payments.ts', {}, { process: { env: { NEXT_PUBLIC_PAYMENTS_OPEN: value } } }).PAYMENTS_OPEN, open);

  const owner = { userId: 'user1', email: 'a@example.invalid' };
  const checkout = async (plan, subscription) => {
    let dispatched = 0;
    const prisma = { user: { findUnique: async () => ({ id: owner.userId, email: owner.email, name: null, subscription }) },
      $transaction: async () => { dispatched++; throw Error('stop'); } };
    const { checkoutOriginal } = load('lib/checkout-session.ts', { ...closed, '@/lib/prisma': { prisma }, '@/lib/stripe': { stripe },
      '@/lib/pricing': load('lib/pricing.ts') }, { process: { env } });
    return { result: await checkoutOriginal(owner, { plan, lang: 'es' }, 'key1', 'eur', () => {}), dispatched };
  };
  const old = { id: 's1', plan: 'pro', status: 'canceled', stripePriceId: 'price_month', stripeCustomerId: 'cus_1' };
  for (const [plan, sub] of [['business_monthly', null], ['business_yearly', null], ['monthly', old], ['yearly', old]]) {
    const { result, dispatched } = await checkout(plan, sub);
    assert.equal(result.status, 423, plan); assert.equal(result.error, 'payments_closed'); assert.equal(dispatched, 0);
  }
  assert.equal((await checkout('monthly', null)).dispatched, 1, 'the first no-card trial stays available');

  const card = load('app/api/stripe/trial-card/route.ts', { ...closed, '@/auth': { auth: async () => ({ user: { id: 'user1' } }) }, '@/lib/prisma': { prisma: null }, '@/lib/stripe': { stripe } });
  assert.equal((await card.GET()).headers.get('location'), '/pricing#pricing-pro');

  let user = { id: 'user1' }; const rows = [];
  const interest = load('app/api/plan-interest/route.ts', { '@/auth': { auth: async () => user && { user } },
    '@/lib/prisma': { prisma: { extensionEvent: { createMany: async args => { assert.equal(args.skipDuplicates, true); rows.push(...args.data); } } } } });
  const post = body => interest.POST(new Request('https://example.invalid', { method: 'POST', body }));
  assert.equal((await post('{"plan":"pro"}')).status, 200);
  assert.equal(rows[0].id, 'funnel:plan_interest:pro:user1');
  for (const bad of ['{"plan":"free"}', 'x', 'null']) assert.equal((await post(bad)).status, 400);
  user = null; assert.equal((await post('{"plan":"pro"}')).status, 401);
  assert.equal(rows.length, 1);
  console.log('PASS: closed payments allow only the no-card trial and record interest once');
})().catch(error => { console.error(error); process.exit(1); });
