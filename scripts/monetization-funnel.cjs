'use strict';

const DAY = 86_400_000;
const CLIENT_RACE = 120_000;
const features = new Set(['generate', 'video-tips', 'ab-test', 'video-batch', 'daily-ideas', 'checkout']);
const origins = new Set(['extension', 'web', 'external', 'direct']);
const plans = new Set(['free', 'pro', 'business']);

function firstBy(rows, key, time = 'createdAt') {
  const first = new Map();
  for (const row of rows) {
    const id = row[key];
    if (id && (!first.has(id) || first.get(id)[time] > row[time])) first.set(id, row);
  }
  return first;
}

async function reportFunnel(db, days, { now = new Date(), payments } = {}) {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw Error('Days must be an integer from 1 to 365');
  const window = { gte: new Date(+now - days * DAY), lt: now };
  const [events, views, admissions] = await Promise.all([
    db.extensionEvent.findMany({
      where: { createdAt: window, action: { startsWith: 'funnel:' } },
      select: { id: true, userId: true, action: true, createdAt: true },
    }),
    db.pageView.findMany({
      where: { path: '/pricing', createdAt: window, internal: false },
      select: { userId: true, funnelContext: true, createdAt: true },
    }),
    db.checkoutAttempt.findMany({
      where: { createdAt: window, user: { is: { NOT: { email: { in: internalEmails, mode: 'insensitive' } } } } },
      select: { userId: true, createdAt: true, state: true },
    }),
  ]);
  const paid = payments === undefined ? null : firstBy(
    payments.filter(row => row.paidAt >= window.gte && row.paidAt < now), 'userId', 'paidAt');
  const checkout = firstBy(admissions, 'userId');
  const byOrigin = new Map();
  const pricingRefs = new Map();
  for (const view of views) {
    const { origin, feature, ref } = view.funnelContext ?? {};
    const group = [origins.has(origin) ? origin : 'unattributed', features.has(feature) ? feature : 'unspecified'].join(':');
    const row = byOrigin.get(group) ?? { views: 0, anonymousViews: 0 };
    row.views++;
    if (!view.userId) row.anonymousViews++;
    byOrigin.set(group, row);
    if (typeof ref === 'string') {
      const visits = pricingRefs.get(ref) ?? [];
      visits.push(view);
      pricingRefs.set(ref, visits);
    }
  }

  const cohorts = new Map();
  const checkoutRequests = [];
  for (const row of events) {
    const [, stage, source, feature, plan] = row.action.split(':');
    if (!['extension', 'web'].includes(source) || !features.has(feature)) continue;
    if (stage === 'checkout_requested') { checkoutRequests.push(row); continue; }
    if ((stage === 'quota_reached' && !plans.has(plan)) || !['quota_reached', 'upgrade_shown', 'upgrade_clicked'].includes(stage)) continue;
    const key = `${source}:${feature}`;
    const cohort = cohorts.get(key) ?? { quota: [], shown: [], clicked: [], pricingUsers: new Map() };
    if (stage === 'quota_reached') cohort.quota.push({ ...row, plan });
    if (stage === 'upgrade_shown') cohort.shown.push(row);
    if (stage === 'upgrade_clicked') {
      cohort.clicked.push(row);
      const prefix = 'funnel:upgrade_clicked:';
      for (const view of row.id.startsWith(prefix) ? pricingRefs.get(row.id.slice(prefix.length)) ?? [] : []) {
        if (view.funnelContext?.origin !== source || view.funnelContext?.feature !== feature
          || (view.userId && view.userId !== row.userId) || +view.createdAt + CLIENT_RACE < +row.createdAt) continue;
        const previous = cohort.pricingUsers.get(row.userId);
        if (!previous || previous > view.createdAt) cohort.pricingUsers.set(row.userId, view.createdAt);
      }
    }
    cohorts.set(key, cohort);
  }

  const requests = firstBy(checkoutRequests, 'userId');
  const lastRequests = new Map();
  for (const request of checkoutRequests) {
    if (!lastRequests.has(request.userId) || lastRequests.get(request.userId) < request.createdAt) {
      lastRequests.set(request.userId, request.createdAt);
    }
  }
  const rows = {};
  for (const [key, cohort] of cohorts) {
    const quota = firstBy(cohort.quota, 'userId');
    const shown = firstBy(cohort.shown, 'userId');
    const clicked = firstBy(cohort.clicked, 'userId');
    const admitted = [];
    let quotaThenShown = 0, shownThenClicked = 0, clickedThenRequested = 0, pricingThenRequested = 0;
    let paidAfterAdmission = 0, fromQuotaThroughCheckout = 0, fromQuotaThroughPayment = 0;
    for (const [id, row] of shown) {
      const prior = quota.get(id);
      if (prior && prior.createdAt <= row.createdAt) quotaThenShown++;
    }
    for (const [id, row] of clicked) {
      const prior = shown.get(id);
      if (prior && +prior.createdAt <= +row.createdAt + CLIENT_RACE) shownThenClicked++;
      const requested = lastRequests.get(id);
      if (requested && +requested + CLIENT_RACE >= +row.createdAt) clickedThenRequested++;
    }
    for (const [id, arrived] of cohort.pricingUsers) {
      const requested = lastRequests.get(id);
      if (requested && +requested + CLIENT_RACE >= +arrived) pricingThenRequested++;
      const admission = checkout.get(id);
      if (!admission || admission.createdAt < arrived) continue;
      admitted.push(admission);
      const hasPaid = paid?.get(id)?.paidAt >= admission.createdAt;
      if (hasPaid) paidAfterAdmission++;
      const quotaAt = quota.get(id)?.createdAt, shownAt = shown.get(id)?.createdAt, clickedAt = clicked.get(id)?.createdAt;
      if (quotaAt && shownAt && clickedAt && quotaAt <= shownAt && +shownAt <= +clickedAt + CLIENT_RACE
        && +clickedAt <= +arrived + CLIENT_RACE) {
        fromQuotaThroughCheckout++;
        if (hasPaid) fromQuotaThroughPayment++;
      }
    }
    rows[key] = {
      quotaEventsByPlan: Object.fromEntries([...plans].map(plan => [plan, cohort.quota.filter(row => row.plan === plan).length])),
      quotaUsers: quota.size,
      ctaShownUsers: shown.size,
      ctaClickedUsers: clicked.size,
      quotaThenShownUsers: quotaThenShown,
      shownThenClickedUsers: shownThenClicked,
      clickedThenCheckoutRequestedUsers: clickedThenRequested,
      clickedThenPricingUsers: cohort.pricingUsers.size,
      pricingThenCheckoutRequestedUsers: pricingThenRequested,
      pricingThenCheckoutAdmittedUsers: admitted.length,
      paidAfterAttributedAdmissionUsers: paid === null ? null : paidAfterAdmission,
      quotaThroughCheckoutUsers: fromQuotaThroughCheckout,
      quotaThroughPaymentUsers: paid === null ? null : fromQuotaThroughPayment,
    };
  }
  return {
    days, from: window.gte, toExclusive: now, bySurfaceAndFeature: rows, pricing: Object.fromEntries(byOrigin),
    checkoutRequestedUsers: requests.size,
    checkoutAdmittedUsers: checkout.size,
    checkoutCompletedAdmissions: admissions.filter(row => row.state === 'complete').length,
    paidUsers: paid?.size ?? null,
    checkoutAdmittedThenPaidUsers: paid === null ? null : [...checkout.entries()]
      .filter(([id, attempt]) => paid.get(id)?.paidAt >= attempt.createdAt).length,
  };
}

// Keep filtering identical to page tracking without loading the app or any credentials.
const { internalAccountEmails: internalEmails } = require('../lib/internal-accounts.ts');

function readPayments(value) {
  if (!Array.isArray(value)) throw Error('Expected a positive first-payment export');
  return value.map(row => {
    const userId = row?.userId, paidAt = new Date(row?.paidAt);
    if (typeof userId !== 'string' || !/^[\w-]{1,128}$/.test(userId) || typeof row.paidAt !== 'string'
      || !Number.isFinite(+paidAt) || !Number.isSafeInteger(row.amountPaidMinor) || row.amountPaidMinor <= 0) {
      throw Error('Invalid first-payment export');
    }
    return { userId, paidAt };
  });
}

async function main() {
  const [days, paymentsFile, ...extra] = process.argv.slice(2);
  const url = process.env.FUNNEL_READONLY_DATABASE_URL;
  if (!/^\d{1,3}$/.test(days ?? '') || +days < 1 || +days > 365 || extra.length || !url) {
    throw Error('Usage: FUNNEL_READONLY_DATABASE_URL=… node scripts/monetization-funnel.cjs DAYS [FIRST_POSITIVE_PAYMENTS.json]');
  }
  const { readFile } = require('node:fs/promises');
  const payments = paymentsFile ? readPayments(JSON.parse(await readFile(paymentsFile, 'utf8'))) : undefined;
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasourceUrl: url });
  try { console.log(JSON.stringify(await reportFunnel(db, Number(days), { payments }), null, 2)); }
  finally { await db.$disconnect(); }
}

module.exports = { reportFunnel, readPayments };
if (require.main === module) main().catch(error => {
  console.error(error.message.startsWith('Usage:') ? error.message : 'Funnel report unavailable');
  process.exitCode = 1;
});
