'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const vm = require('node:vm');
const { test } = require('node:test');
const { NextRequest, NextResponse } = require('next/server');
const { load } = require('./route-harness.cjs');

test('only a new install opens the tagged extension welcome tab', async () => {
  let onInstall;
  const tabs = [];
  vm.runInNewContext(readFileSync('chrome-extension/background.js', 'utf8'), {
    URL, crypto: { randomUUID },
    chrome: {
      i18n: { getUILanguage: () => 'pt-BR' },
      runtime: { onInstalled: { addListener: fn => { onInstall = fn; } }, onMessage: { addListener() {} } },
      storage: { onChanged: { addListener() {} } },
      tabs: { async create({ url }) { tabs.push(new URL(url)); } },
    },
  });
  onInstall({ reason: 'update' });
  assert.equal(tabs.length, 0);
  onInstall({ reason: 'install' });
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].origin + tabs[0].pathname, 'https://ytubviral.com/extension');
  assert.equal(tabs[0].searchParams.get('utm_source'), 'cws_install');
  assert.equal(tabs[0].searchParams.get('lang'), 'pt');
  assert.match(tabs[0].searchParams.get('install_ref'), /^[a-f0-9-]{36}$/);
});

test('the tracking route writes install, upgrade, invite and valid authenticated value-offer events', async () => {
  const pages = new Map(), events = [], steps = [];
  const prisma = {
    async $executeRaw(sql, ...params) { steps.push(params); },
    pageView: {
      async create({ data }) { if (!pages.has(data.id)) pages.set(data.id, data); },
    },
    extensionEvent: { async create({ data }) { events.push(data); } },
  };
  const route = load('app/api/track/route.ts', {
    'next/server': { NextResponse }, crypto: require('node:crypto'),
    '@/lib/prisma': { prisma }, '@/auth': { auth: async () => null },
    '@/lib/rate-limit-db': { rateLimitRequest: async () => true },
    '@/lib/internal-accounts': { isInternalAccount: () => false },
    '@/lib/extension-me-native-authorization': {
      authorizeExtensionMe: async () => ({}), readExtensionMe: async () => ({ userId: 'owner', email: 'creator@example.invalid' }),
    },
  });
  const post = (body, bearer) => route.POST(new NextRequest('https://synthetic.invalid/api/track', {
    method: 'POST', headers: { host: 'synthetic.invalid', cookie: 'ytubviral_lang=pt', ...(bearer ? { authorization: 'Bearer fixture' } : {}) },
    body: JSON.stringify(body),
  }));
  const ref = randomUUID();
  await post({ path: '/extension', funnel: { source: 'cws_install', ref } });
  await post({ path: '/extension', funnel: { source: 'cws_install', ref } });
  assert.equal(pages.size, 1);
  assert.equal(pages.get('funnel:cws_install:' + ref).funnelContext.ref, ref);
  assert.equal(pages.get('funnel:cws_install:' + ref).funnelContext.lang, 'pt');
  const progress = { event: 'onboarding_step', source: 'extension', ref, step: 'seo', completed: true };
  for (const patch of [{ step: 'fake' }, { completed: 'true' }, { ref: 'invalid' }, { source: 'web' }, {}]) {
    await post({ ...progress, ...patch });
  }
  assert.deepEqual(steps, [['onboarding_seo', JSON.stringify({ event: 'onboarding_step', step: 'seo', completed: true }),
    'funnel:cws_install:' + ref, 'onboarding_seo']]);
  for (const event of ['upgrade_clicked', 'invite_clicked']) {
    await post({ event, source: 'extension', feature: 'daily-ideas' }, true);
  }
  await post({ event: 'payment', source: 'extension', feature: 'checkout' }, true);
  const stages = ['value_offer_shown', 'value_offer_clicked', 'value_offer_dismissed'];
  const offer = { event: stages[0], source: 'extension', moment: 'seo_quick_wins', lang: 'hi', ref };
  await post(offer, false);
  for (const invalid of [{ lang: 'xx' }, { moment: 'unknown' }, { source: 'web' }, { ref: 'invalid' }]) {
    await post({ ...offer, ...invalid }, true);
  }
  for (const event of stages) await post({ ...offer, event }, true);
  assert.deepEqual(events.map(event => event.action), [
    'funnel:upgrade_clicked:extension:daily-ideas', 'funnel:invite_clicked:extension:daily-ideas',
    ...stages.map(stage => `funnel:${stage}:extension:seo_quick_wins:hi`),
  ]);
  assert.deepEqual(events.slice(2).map(event => event.id), stages.map(stage => `funnel:${stage}:owner:${ref}`));
  for (const event of ['comparator_opened', 'comparator_limit_hit']) {
    const count = events.length;
    await post({ ...offer, event, moment: 'popup' }, true);
    await post({ ...offer, event, moment: 'comparator' }, true);
    assert.equal(events.length, count + 1);
    assert.equal(events.at(-1).action, 'funnel:' + event + ':extension:comparator:hi');
  }
  await post({ path: '/pricing', funnel: { source: 'extension', campaign: 'value_moment' } });
  assert.equal(pages.get(undefined).funnelContext.campaign, 'value_moment');
  for (const moment of ['seo_card', 'video_batch', 'daily_ideas', 'popup', 'comparator']) {
    await post({ ...offer, moment, ref: randomUUID() }, true);
    assert.equal(events.at(-1).action, 'funnel:value_offer_shown:extension:' + moment + ':hi');
    for (const event of ['value_offer_visible', 'checkout_started_from_extension']) {
      await post({ ...offer, event, moment, ref: randomUUID() }, true);
      assert.equal(events.at(-1).action, 'funnel:' + event + ':extension:' + moment + ':hi');
    }
    pages.delete(undefined); // Each ordinary page view gets a new database ID.
    await post({ path: '/pricing', funnel: { source: 'extension', campaign: 'value_moment', feature: moment } });
    assert.equal(pages.get(undefined).funnelContext.moment, moment);
  }
});

test('first quota day, exhaustion and initiated checkout are idempotent', async () => {
  const events = new Map(), pending = [];
  const funnel = load('lib/monetization-funnel.ts', {
    'next/server': { after: fn => pending.push(fn) }, '@/lib/internal-accounts': {},
    '@/lib/prisma': { prisma: { extensionEvent: {
      async createMany({ data, skipDuplicates }) {
        assert(skipDuplicates);
        for (const event of data) if (!events.has(event.id)) events.set(event.id, event);
      },
    } } },
  });
  const quota = { remainingDays: 0, resetsAt: '2027-01-01T00:00:00.000Z' };
  funnel.trackExtensionQuotaUse('owner', 'daily-ideas', { ...quota, remainingDays: 5 }, true);
  funnel.trackExtensionQuotaUse('owner', 'video-batch', { ...quota, remainingDays: 4 }, true);
  funnel.trackExtensionQuotaUse('owner', 'video-batch', quota, true);
  funnel.trackExtensionQuotaUse('owner', 'video-batch', quota, false);
  funnel.trackCheckoutStarted('owner', 'checkout-key', 'extension');
  funnel.trackCheckoutStarted('owner', 'checkout-key', 'extension');
  funnel.trackCheckoutStarted('owner', 'comparison', 'extension', 'value_moment', 'comparator');
  await Promise.all(pending.map(fn => fn()));
  assert.deepEqual([...events.values()].map(event => event.action), [
    'funnel:first_quota_day:extension:daily-ideas', 'funnel:quota_exhausted:extension:video-batch', 'funnel:checkout_started:extension:checkout',
    'funnel:checkout_started:extension:checkout:value_moment:comparator',
  ]);
});
