'use strict';
const assert = require('node:assert/strict');

const month = 'price_synthetic_monthly';
const year = 'price_synthetic_yearly';
const couponId = 'ytv-fundador-50';
const products = ['prod_FounderMonth', 'prod_FounderYear'];
const env = { STRIPE_PRO_PRICE_ID: month, STRIPE_PRO_YEARLY_PRICE_ID: year };

function founderStripeFixture(config = {}) {
  const calls = [];
  let coupon = {
    id: couponId, valid: true, percent_off: 50, duration: 'forever',
    max_redemptions: 20, times_redeemed: 3, redeem_by: null, applies_to: { products },
    ...config.coupon,
  };
  let missing = config.missing === true;
  return {
    calls,
    setCoupon(next) { coupon = { ...coupon, ...next }; },
    stripe: {
      prices: {
        async retrieve(id, options) {
          assert.equal(JSON.stringify(options), '{"expand":["currency_options"]}');
          assert([month, year].includes(id));
          calls.push(id);
          const monthly = id === month;
          const cents = monthly ? 999 : 9999;
          return {
            id, active: true, product: products[monthly ? 0 : 1], currency: 'eur', unit_amount: cents,
            recurring: { interval: monthly ? 'month' : 'year', interval_count: 1 },
            currency_options: { usd: { unit_amount: config.wrongCurrencyPrice ? cents + 1 : cents } },
          };
        },
      },
      coupons: {
        async retrieve(id, params) {
          calls.push('retrieve');
          assert.equal(id, couponId);
          assert.equal(JSON.stringify(params), '{"expand":["applies_to"]}');
          if (config.retrievalError) throw Error('private Stripe failure');
          if (missing) throw Object.assign(Error('Missing'), { code: 'resource_missing', statusCode: 404 });
          return coupon;
        },
        async create(params, options) {
          calls.push('create');
          assert.deepEqual(JSON.parse(JSON.stringify(params)), {
            id: couponId, name: 'YTubViral Founder', percent_off: 50, duration: 'forever', max_redemptions: 20,
            applies_to: { products }, expand: ['applies_to'],
          });
          assert.equal(options.idempotencyKey, couponId);
          missing = false;
          if (config.createRace) throw Object.assign(Error('Concurrent creation'), { code: 'resource_already_exists' });
          return coupon;
        },
      },
    },
  };
}

module.exports = { founderStripeFixture, couponId, env };
