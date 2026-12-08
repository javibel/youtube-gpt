'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { load } = require('./route-harness.cjs');
const { couponId, env, founderStripeFixture } = require('./founder-stripe-fixture.cjs');
const pricing = load('lib/pricing.ts');

function harness(config) {
  let time = 0;
  const stripe = founderStripeFixture(config);
  const globals = { process: { env }, Date: class extends Date { static now() { return time; } } };
  const deps = { '@/lib/pricing': pricing, '@/lib/stripe': { stripe: stripe.stripe } };
  const offer = load('lib/founder-offer.ts', deps, globals);
  const route = load('app/api/founder-offer/route.ts', { ...deps, '@/lib/founder-offer': offer });
  return { ...offer, ...route, ...stripe, advance: ms => { time += ms; } };
}

test('retrieves the existing coupon with expanded product restrictions', async () => {
  const h = harness();
  assert.equal((await h.ensureFounderCoupon()).id, couponId);
  assert.deepEqual(h.calls, [env.STRIPE_PRO_PRICE_ID, env.STRIPE_PRO_YEARLY_PRICE_ID, 'retrieve']);
});

for (const createRace of [false, true]) {
  test('creates the missing coupon idempotently; concurrent winner: ' + createRace, async () => {
    const h = harness({ missing: true, createRace });
    assert.equal(await h.founderSeatsLeft(), 17);
    assert.equal(h.calls.filter(call => call === 'create').length, 1);
    assert.equal(h.calls.filter(call => call === 'retrieve').length, createRace ? 2 : 1);
  });
}

for (const config of [
  { retrievalError: true },
  { coupon: { times_redeemed: 20 } },
  { coupon: { valid: false } },
  { coupon: { duration: 'once' } },
  { coupon: { applies_to: { products: ['prod_Business'] } } },
  { wrongCurrencyPrice: true },
]) {
  test('offers zero seats for ' + JSON.stringify(config), async () => {
    const h = harness(config);
    const res = await h.GET(new Request('https://example.invalid/api/founder-offer?lang=es'));
    assert.deepEqual(await res.json(), { seatsLeft: 0, active: false });
    assert(!h.calls.includes('create'));
  });
}

test('public endpoint coalesces requests and refreshes the count after five minutes', async () => {
  const h = harness();
  const plain = new Request('https://example.invalid/api/founder-offer');
  const us = new Request(plain.url + '?lang=en', { headers: { 'x-vercel-ip-country': 'US' } });
  const es = new Request(plain.url + '?lang=es', { headers: { 'x-vercel-ip-country': 'ES' } });
  const [unlocalized, english, spanish] = await Promise.all([h.GET(plain), h.GET(us), h.GET(es)]);
  assert.equal(unlocalized.status, 200);
  assert.equal(english.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await unlocalized.json(), { seatsLeft: 17, active: true });
  assert.deepEqual(await english.json(), { seatsLeft: 17, active: true, monthlyLabel: 'Founder price: $4.99/mo forever' });
  assert.deepEqual(await spanish.json(), { seatsLeft: 17, active: true, monthlyLabel: 'Precio Fundador: 4,99€/mes para siempre' });
  h.setCoupon({ times_redeemed: 20 });
  h.advance(299_999);
  assert.equal(await h.founderSeatsLeft(), 17);
  assert.equal(h.calls.filter(call => call === 'retrieve').length, 1);
  h.advance(1);
  assert.deepEqual(await (await h.GET(plain)).json(), { seatsLeft: 0, active: false });
  assert.equal(h.calls.filter(call => call === 'retrieve').length, 2);
});
