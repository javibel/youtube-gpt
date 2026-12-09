'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { load } = require('./route-harness.cjs');

// This opt-in test only accepts the dedicated disposable cluster inside this
// checkout: initdb -A trust -U referral_fixture -D .next/creator-referrals-pg,
// then postgres -D .next/creator-referrals-pg -h 127.0.0.1 -p 55439.
test('real PostgreSQL verification, month cap and positive invoice deduplication', {
  skip: process.env.YTV_CREATOR_REFERRAL_PG_TEST !== '1',
}, async () => {
  const uri = 'postgresql://referral_fixture@127.0.0.1:55439/postgres';
  const cluster = new PrismaClient({ datasources: { db: { url: uri } } });
  const schema = 'creator_referral_' + randomBytes(6).toString('hex');
  const dir = path.resolve(__dirname, '../../.next/creator-referrals-pg');
  let prisma;
  try {
    const [identity] = await cluster.$queryRawUnsafe(
      "SELECT current_setting('data_directory') AS directory, current_user::text AS owner",
    );
    assert.equal(path.resolve(identity.directory).toLowerCase(), dir.toLowerCase());
    assert.equal(identity.owner, 'referral_fixture');
    await cluster.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    prisma = new PrismaClient({ datasources: { db: { url: uri + '?schema=' + schema } } });
    const exec = (sql, ...args) => prisma.$executeRawUnsafe(sql, ...args);
    await exec(`CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT,
      "emailVerified" TIMESTAMP(3), "referralCode" TEXT UNIQUE, "referredBy" TEXT, "referralRewardedAt" TIMESTAMP(3))`);
    await exec(`CREATE TABLE email_verification_tokens (email TEXT, token TEXT, expires TIMESTAMP(3))`);
    await exec(`CREATE TABLE subscriptions ("userId" TEXT, "stripeSubscriptionId" TEXT, "stripeCustomerId" TEXT, plan TEXT)`);
    await exec(`CREATE TABLE checkout_attempts ("userId" TEXT, "stripeCustomerId" TEXT, "stripeSessionId" TEXT)`);
    await exec(`CREATE TABLE extension_events (id TEXT PRIMARY KEY, "userId" TEXT REFERENCES users(id), action TEXT, "createdAt" TIMESTAMP(3))`);

    const deps = { '@/lib/prisma': { prisma } };
    const referrals = load('lib/creator-referrals.ts', deps);
    const verification = load('lib/email-verification-server.ts', deps);
    const payment = load('lib/stripe-payment-funnel.ts', deps);
    const ownerCode = '1111aaaa', now = new Date();
    const verified = now.toISOString();
    const { start, next } = referrals.extensionQuotaMonth(verified.slice(0, 10));
    const seed = (id, email, code = null, ref = null, when = null, reward = null) =>
      exec(`INSERT INTO users (id,email,"referralCode","referredBy","emailVerified","referralRewardedAt")
        VALUES ($1,$2,$3,$4,$5::timestamp,$6::timestamp)`, id, email, code, ref, when, reward);
    const state = id => prisma.user.findUniqueOrThrow({ where: { id }, select: { referralRewardedAt: true, emailVerified: true } });
    const limit = id => referrals.extensionFreeDays(prisma, id, start, next);
    const count = () => referrals.countVerifiedInvites(prisma, ownerCode, start, next);
    await seed('owner', 'owner@example.invalid', ownerCode, null, verified);
    await seed('one', 'one@example.invalid', null, ownerCode);
    await exec(`INSERT INTO email_verification_tokens VALUES ('one@example.invalid', '123456', now() AT TIME ZONE 'utc' + interval '1 minute')`);
    assert.equal(await limit('one'), 6);
    assert.equal(await count(), 0);
    const results = await Promise.all(Array.from({ length: 5 }, () => verification.consumeEmailVerification('one@example.invalid', '123456')));
    assert.equal(results.filter(result => result.status === 'verified').length, 1, JSON.stringify(results));
    assert.equal(results.filter(result => result.status === 'invalid').length, 4);
    assert.deepEqual((await state('one')).referralRewardedAt, (await state('one')).emailVerified);
    assert.equal(await count(), 1);
    assert.equal(await limit('one'), 12);
    assert.equal(await limit('owner'), 12);
    const following = referrals.extensionQuotaMonth(next);
    assert.equal(await referrals.extensionFreeDays(prisma, 'one', following.start, following.next), 6);

    await seed('legacy', 'legacy@example.invalid', null, ownerCode, '2020-01-01', verified);
    await seed('self', 'self@example.invalid', '12345678', '12345678');
    await seed('disposable', 'creator@mailinator.com', null, ownerCode);
    for (const id of ['self', 'disposable']) {
      await referrals.verifyGoogleCreatorAccount(prisma, id);
      assert.equal((await state(id)).referralRewardedAt, null);
      assert.equal(await limit(id), 6);
    }
    assert.equal(await count(), 1);
    await Promise.all(Array.from({ length: 7 }, async (_, i) => {
      const id = 'google-' + i;
      await seed(id, id + '@example.invalid', null, ownerCode);
      await referrals.verifyGoogleCreatorAccount(prisma, id);
      const before = (await state(id)).referralRewardedAt;
      await referrals.verifyGoogleCreatorAccount(prisma, id);
      assert(before);
      assert.deepEqual((await state(id)).referralRewardedAt, before);
    }));
    assert.equal(await count(), 8);
    assert.equal(await limit('owner'), 36);

    await exec(`INSERT INTO checkout_attempts VALUES ('one','cus_fixture','cs_fixture')`);
    const invoice = { object: 'invoice', id: 'in_fixture', paid: true, status: 'paid', customer: 'cus_fixture', subscription: 'sub_fixture' };
    const paid = cents => payment.recordPaidInvoice({
      data: { object: { ...invoice, amount_paid: cents } }, created: Math.floor(Date.now() / 1000),
    }, () => {});
    await paid(0);
    assert.deepEqual(await prisma.$queryRawUnsafe('SELECT id FROM extension_events'), []);
    await Promise.all([paid(499), paid(499)]);
    assert.deepEqual(await prisma.$queryRawUnsafe('SELECT id, "userId", action FROM extension_events'), [{
      id: 'funnel:payment:in_fixture', userId: 'one', action: 'funnel:payment:stripe:checkout',
    }]);
  } finally {
    if (prisma) {
      await prisma.$disconnect();
      await cluster.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    }
    await cluster.$disconnect();
  }
});
