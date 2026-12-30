'use strict';
const assert = require('node:assert/strict');
const { load } = require('./route-harness.cjs');
const DAY = 86400, now = Math.floor(Date.now() / 1000);
function setup({ lang = 'es', plan = 'pro', outcome = 'provider-accepted', sub: over = {} } = {}) {
  const log = new Set(), mails = [];
  const row = { userId: 'u1', plan, status: 'active', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', user: { email: 'a@example.invalid', lang } };
  const sub = { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, cancel_at: null, currency: 'eur', start_date: now, trial_end: null,
    current_period_end: now + 18 * DAY, discount: null, items: { data: [{ price: { unit_amount: 999, recurring: { interval: 'month' } } }] }, ...over };
  const key = d => [d.userId, d.sequence, d.step].join();
  const mocks = {
    '@/lib/prisma': { prisma: { subscription: { findMany: async () => [row], findUnique: async () => row },
      emailLog: { createMany: async ({ data: [d] }) => log.has(key(d)) ? { count: 0 } : (log.add(key(d)), { count: 1 }), deleteMany: async ({ where }) => { log.delete(key(where)); } } } },
    '@/lib/stripe': { stripe: { subscriptions: { retrieve: async () => sub } } },
    '@/lib/send-email': { sendDomainEmailOriginal: async m => { mails.push(m); return typeof outcome === 'function' ? outcome() : outcome; } },
  };
  return { api: load('lib/subscription-notices.ts', mocks, { Intl, Date }), mails, log, sub };
}
(async () => {
  let s = setup();
  assert.deepEqual({ ...await s.api.runSubscriptionNotices() }, { subscriptions: 1, contracts: 1, renewals: 1, failed: 0 });
  await s.api.runSubscriptionNotices();
  assert.equal(s.mails.length, 2, 'each notice goes out once');
  assert.match(s.mails[0].html, /9,99.*al mes/s); assert.match(s.mails[0].html, /14 días naturales/); assert.match(s.mails[0].html, /ytubviral\.com\/withdraw/);
  assert.match(s.mails[1].html, /se renovará el/);
  // The next period needs its own notice.
  s.sub.current_period_end += 1 * DAY; await s.api.runSubscriptionNotices(); assert.equal(s.mails.length, 3);

  s = setup({ sub: { discount: { coupon: { duration: 'forever', percent_off: 50 } } } });
  await s.api.runSubscriptionNotices(); assert.match(s.mails[1].html, /4,99/);
  s = setup({ sub: { discount: { coupon: { duration: 'once', percent_off: 50 } } } });
  await s.api.runSubscriptionNotices(); assert.doesNotMatch(s.mails[1].html, /al mes/, 'an uncertain price is not stated');

  for (const [name, sub, renewals, contracts] of [['14 days left', { current_period_end: now + 14 * DAY }, 0, 1], ['22 days left', { current_period_end: now + 22 * DAY }, 0, 1],
    ['cancelled', { cancel_at_period_end: true }, 0, 0], ['another customer', { customer: 'cus_2' }, 0, 0],
    ['trial', { status: 'trialing', trial_end: now + 7 * DAY, current_period_end: now + 18 * DAY }, 0, 1]]) {
    const r = await setup({ sub }).api.runSubscriptionNotices(); assert.equal(r.renewals, renewals, name); assert.equal(r.contracts, contracts, name);
  }
  let fail = true; s = setup({ lang: 'fr', outcome: () => fail ? 'not-issued' : 'provider-accepted' });
  assert.equal((await s.api.runSubscriptionNotices()).failed, 2); fail = false;
  assert.equal((await s.api.runSubscriptionNotices()).contracts, 1, 'a mail that never left is retried');
  assert.match(s.mails.at(-1).html, /will renew/);
  s = setup({ outcome: 'unconfirmed' }); await s.api.runSubscriptionNotices(); await s.api.runSubscriptionNotices(); assert.equal(s.mails.length, 2, 'an ambiguous send is not repeated');

  let session = { user: { id: 'u1' } }, allowed = true, ack = 'provider-accepted'; const rows = [], mails = [];
  const route = load('app/api/withdraw/route.ts', { '@/auth': { auth: async () => session }, '@/lib/rate-limit-db': { rateLimitDb: async () => allowed },
    '@/lib/prisma': { prisma: { user: { findUnique: async () => ({ email: 'a@example.invalid', lang: 'es', subscription: { plan: 'pro', stripeSubscriptionId: 'sub_1' } }) },
      extensionEvent: { createMany: async a => rows.push(...a.data) } } },
    '@/lib/send-email': { sendDomainEmailOriginal: async m => { mails.push(m); return ack; } } }, { process: { env: {} }, Date });
  const post = body => route.POST(new Request('https://example.invalid', { method: 'POST', body }));
  const ok = await post(JSON.stringify({ name: '<b>Ana</b>' })), body = await ok.json();
  assert.equal(ok.status, 200); assert.equal(body.acknowledged, true); assert.ok(body.at);
  assert.equal(mails.length, 2); assert.equal(mails[0].to, 'a@example.invalid'); assert.equal(mails[1].to, 'hello@ytubviral.com');
  assert.doesNotMatch(mails[0].html, /<b>Ana/); assert.match(mails[0].html, /sub_1/); assert.equal(rows.length, 1); assert.match(rows[0].action, /^withdrawal:web:pro$/);
  ack = 'not-issued'; assert.equal((await (await post('{"name":"Ana"}')).json()).acknowledged, false);
  for (const bad of ['x', 'null', '{"name":" "}', JSON.stringify({ name: 'a'.repeat(121) })]) assert.equal((await post(bad)).status, 400);
  allowed = false; assert.equal((await post('{"name":"Ana"}')).status, 429);
  session = null; assert.equal((await post('{"name":"Ana"}')).status, 401);
  console.log('PASS: contract, renewal and withdrawal notices');
})().catch(error => { console.error(error); process.exit(1); });
