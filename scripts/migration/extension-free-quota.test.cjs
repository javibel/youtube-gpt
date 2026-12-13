'use strict';
const assert = require('node:assert/strict');
const { load } = require('./route-harness.cjs');

const accountId = 'free-account', video = 'ABCdeFgh_01';
const days = new Set(), snapshots = new Map(), ideas = new Set();
let plan = 'free', started = 0, lockCalls = 0, flag = '1';
const db = {
  $transaction: fn => fn(db),
  $queryRawUnsafe: async (sql, id) => {
    assert.match(sql,/FOR UPDATE/);
    assert.equal(id,accountId);
    lockCalls++;
    return [{id}];
  },
  subscription: { findUnique: async () => ({plan,status:'active',stripePriceId:null}) },
  user: { findUnique: async () => ({referralCode:null,referralRewardedAt:null,emailVerified:null}) },
  dailyIdea: { count: async ({where}) => [...ideas].filter(day => day >= where.date.gte && day < where.date.lt).length },
  extensionVideoQuotaDay: {
    count: async query => (await db.extensionVideoQuotaDay.findMany(query)).length,
    findMany: async ({where}) => [...days].filter(day => day >= where.day.gte && day < where.day.lt).map(day => ({day})),
    create: async ({data}) => { assert(!days.has(data.day)); days.add(data.day); },
  },
  extensionVideoSnapshot: {
    upsert: async ({create}) => snapshots.set(create.videoId,create),
    findMany: async ({where}) => where.videoId.in.flatMap(id => snapshots.has(id) ? [snapshots.get(id)] : []),
  },
};
const env = { get EXTENSION_FREE_QUOTA_ENABLED() { return flag; } };
const deps = { '@/lib/prisma': {prisma:db}, '@/lib/plans': {hasPaidAccess:()=>true} };
const quota = load('lib/extension-free-quota.ts',deps,{process:{env}});
const earned = { remainingDays: 11, blocked: false, trialEligible: true, resetsAt: '2027-01-01T00:00:00.000Z' };
assert.equal(quota.projectExtensionQuota(earned, '1').remainingDays, 6);
assert.equal(quota.projectExtensionQuota(earned, '2').remainingDays, 11);
const run = (day, owner=accountId, basicExpected=false, empty=false) => quota.withExtensionVideoQuota(owner, [video], Date.parse(day), () => {}, async basic => {
  started++;
  assert.equal(basic,basicExpected);
  return {videos:empty ? [] : [{videoId:video,subscriberState:'available'}],missingVideoIds:empty?[video]:[],subscriberEnrichment:'available'};
});
(async () => {
  assert.equal((await run('2026-12-01T04:00Z',accountId,false,true)).extensionQuota.remainingDays,6);
  assert.equal((await run('2026-12-01T12:00Z')).extensionQuota.remainingDays,5);
  assert.equal((await run('2026-12-01T23:59Z')).extensionQuota.remainingDays,5);
  assert.equal(days.size,1);
  const counters = load('lib/extension-free-quota.ts', deps, {
    process: { env }, Date: class extends Date { constructor() { super('2026-12-13T10:00:00Z'); } },
  });
  const remaining = await counters.popupQuota(accountId);
  assert.equal(remaining.videos, 5);
  assert.equal(remaining.ideas, 6);
  assert.equal(days.size, 1);
  for (let day=2;day<=6;day++) {
    const when='2026-12-0'+day+'T00:00Z';
    assert.equal((await run(when)).extensionQuota.remainingDays,6-day);
  }
  assert.equal((await run('2026-12-06T23:59Z')).extensionQuota.blocked,false);
  const fetches = started, cached = await run('2026-12-07T00:00Z');
  assert.equal(cached.extensionQuota.blocked,true);
  assert.equal(cached.extensionQuota.resetsAt,'2027-01-01T00:00:00.000Z');
  assert.equal(cached.videos[0].observedAt,'2026-12-06T23:59:00.000Z');
  assert.equal(started,fetches);
  assert.equal((await run('2027-01-01T00:00Z')).extensionQuota.remainingDays,5);
  for (const day of days) if (day.startsWith('2026-12')) ideas.add(day);
  assert.equal((await quota.dailyIdeasExtensionQuota(accountId,'2026-12-07')).blocked,true);
  assert.equal((await quota.dailyIdeasExtensionQuota(accountId,'2026-12-06',true)).blocked,false);
  assert.equal((await quota.dailyIdeasExtensionQuota(accountId,'2027-01-01')).remainingDays,6);
  for (const paid of ['pro','business']) {
    plan=paid;
    assert.equal((await run('2026-12-07T00:00Z')).extensionQuota,undefined);
    assert.equal(await quota.dailyIdeasExtensionQuota(accountId,'2026-12-07'),undefined);
  }
  const locks=lockCalls;
  await run('2026-12-07T00:00Z',null,true);
  assert.equal(lockCalls,locks);
  flag=undefined; plan='free';
  assert.notEqual(await quota.dailyIdeasExtensionQuota(accountId,'2026-12-07'),undefined);
  flag='0';
  await run('2026-12-07T00:00Z',null);
  assert.equal((await run('2026-12-07T00:00Z')).extensionQuota,undefined);
  assert.equal(await quota.dailyIdeasExtensionQuota(accountId,'2026-12-07'),undefined);
  assert.equal(lockCalls,locks);
  console.log('PASS: six UTC days, same-day rereads, saved results, reset, paid plans, public basics and flag off');
})().catch(error => { console.error(error); process.exitCode = 1; });
