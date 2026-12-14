import { after } from 'next/server';
import { isInternalAccount } from '@/lib/internal-accounts';
import { getUserPlan } from '@/lib/plans';
import { prisma } from '@/lib/prisma';
import { isLang } from '@/lib/language';
import { type ValueOfferMoment, isValueOfferMoment, isValueOfferCampaign, VALUE_OFFER_CAMPAIGN } from '@/lib/checkout-contract';

type Surface = 'web' | 'extension';
const features = ['generate', 'video-tips', 'ab-test', 'video-batch', 'daily-ideas', 'checkout', 'invite'] as const;
type Feature = typeof features[number];
const isFeature = (value: unknown): value is Feature => features.some(feature => feature === value);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const isRef = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

export function funnelEnabled() {
  return process.env.MONETIZATION_FUNNEL_ENABLED !== '0';
}

export function readUpgradeEvent(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const { event, source, feature, ref, moment, lang } = value as Record<string, unknown>;
  if (event === 'comparator_opened' || event === 'comparator_limit_hit') {
    if (source !== 'extension' || moment !== 'comparator' || !isLang(lang) || !isRef(ref)) return null;
    return { event, source, moment, lang, ref } as const;
  }
  if (event === 'value_offer_visible' || event === 'checkout_started_from_extension'
      || event === 'value_offer_shown' || event === 'value_offer_clicked' || event === 'value_offer_dismissed') {
    if (source !== 'extension' || (moment !== 'seo_quick_wins' && !isValueOfferMoment(moment)) || !isLang(lang) || !isRef(ref)) return null;
    return { event, source, moment, lang, ref } as const;
  }
  if ((event !== 'upgrade_shown' && event !== 'upgrade_clicked' && event !== 'checkout_requested' && event !== 'invite_clicked')
    || (source !== 'web' && source !== 'extension') || !isFeature(feature)
    || (ref !== undefined && !isRef(ref))) return null;
  if (event === 'checkout_requested' && (source !== 'web' || ref !== undefined)) return null;
  if (event === 'invite_clicked' && !['invite', 'daily-ideas', 'video-batch'].includes(feature)) return null;
  return { event, source, feature, ref } as const;
}

export function extensionInstallAttribution(value: unknown) {
  if (!value || typeof value !== 'object') return undefined;
  const { source, ref } = value as Record<string, unknown>;
  return source === 'cws_install' && isRef(ref) ? { source, ref } : undefined;
}

export function pricingAttribution(value: unknown, referrer: unknown) {
  const attrs = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const { source, medium, feature, ref, campaign } = attrs;
  const origin = source === 'extension' || source === 'web' ? source : referrerOrigin(referrer);
  const fromLegacyLink = medium === 'abtest' ? 'ab-test' : medium === 'quota' || medium === 'panel' ? 'generate' : undefined;
  const attributedFeature = isFeature(feature) ? feature : origin === 'extension' ? fromLegacyLink : undefined;
  return {
    origin,
    ...(isValueOfferCampaign(source, campaign) ? { campaign: VALUE_OFFER_CAMPAIGN, ...(isValueOfferMoment(feature) ? { moment: feature } : {}) } : {}),
    ...(attributedFeature ? { feature: attributedFeature } : {}),
    ...(isRef(ref) && attributedFeature && (origin === 'web' || origin === 'extension') ? { ref } : {}),
  };
}

function referrerOrigin(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return 'direct';
  try {
    const url = new URL(value);
    if (url.protocol === 'chrome-extension:') return 'extension';
    return ['ytubviral.com', 'www.ytubviral.com'].includes(url.hostname) ? 'web' : 'external';
  } catch {
    return 'direct';
  }
}

export async function recordUpgradeEvent(userId: string, event: NonNullable<ReturnType<typeof readUpgradeEvent>>) {
  const { event: stage, source, ref } = event;
  const context = event.moment ? event.moment + ':' + event.lang : event.feature;
  await prisma.extensionEvent.create({ data: {
    userId, action: `funnel:${stage}:${source}:${context}`,
    ...(ref ? { id: event.moment ? `funnel:${stage}:${userId}:${ref}` : `funnel:${stage}:${ref}` } : {}),
  } });
}

type QuotaFeature = 'daily-ideas' | 'video-batch';
type Milestone = { id: string; userId: string; action: string; createdAt: Date };

function trackMilestones(events: Milestone[]) {
  if (events.length === 0) return;
  try {
    after(async () => {
      try { await prisma.extensionEvent.createMany({ data: events, skipDuplicates: true }); } catch {}
    });
  } catch { /* Analytics leaves the original response intact. */ }
}

export function trackExtensionQuotaUse(userId: string, feature: QuotaFeature,
  quota: { remainingDays: number; resetsAt: string } | undefined, usedToday: boolean) {
  if (!funnelEnabled() || !quota) return;
  const createdAt = new Date();
  const events: Milestone[] = [];
  if (usedToday) events.push({
    id: `funnel:first_quota_day:${userId}`, userId, createdAt, action: `funnel:first_quota_day:extension:${feature}`,
  });
  if (quota.remainingDays === 0) events.push({
    id: `funnel:quota_exhausted:${userId}:${feature}:${quota.resetsAt}`,
    userId, createdAt, action: `funnel:quota_exhausted:extension:${feature}`,
  });
  trackMilestones(events);
}

export function trackCheckoutStarted(userId: string, key: string, source: Surface, campaign?: typeof VALUE_OFFER_CAMPAIGN, moment?: ValueOfferMoment) {
  if (!funnelEnabled()) return;
  trackMilestones([{
    id: `funnel:checkout_started:${userId}:${key}`, userId, createdAt: new Date(),
    action: campaign ? `funnel:checkout_started:extension:checkout:${campaign}` + (moment ? `:${moment}` : '') : `funnel:checkout_started:${source}:checkout`,
  }]);
}

export function trackQuotaResponse(response: Response, owner: { id: string; email?: string | null },
  source: Surface, feature: Feature): Response {
  if (!funnelEnabled() || response.status !== 429 || isInternalAccount(owner.email)) return response;
  try {
    const { id } = owner;
    const payload = response.clone().json().catch(() => null);
    const observedAt = new Date();
    after(async () => {
      try {
        const body = await payload;
        if (body?.limitReached !== true) return;
        const plan = await getUserPlan(id);
        await prisma.extensionEvent.create({ data: {
          userId: id, action: `funnel:quota_reached:${source}:${feature}:${plan}`, createdAt: observedAt,
        } });
      } catch {
        // Analytics is independent of generation and its response.
      }
    });
  } catch {
    // A missing request lifecycle must also leave the response intact.
  }
  return response;
}
