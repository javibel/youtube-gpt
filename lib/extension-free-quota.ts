import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hasPaidAccess } from '@/lib/plans';
import type { readBatchYoutube, BatchVideo } from '@/lib/extension-video-batch-youtube';
import { extensionFreeDays, extensionQuotaMonth, FREE_EXTENSION_DAYS } from '@/lib/creator-referrals';

export function extensionQuotaEnabled() {
  // On by default since extension 2.13.0 is live (09/12); set '0' or 'false' to switch it off.
  const v = process.env.EXTENSION_FREE_QUOTA_ENABLED?.trim().toLowerCase();
  return v !== '0' && v !== 'false';
}

function status(used: number, foundToday: boolean, next: string, trialEligible: boolean, quotaDays: number) {
  return { remainingDays: Math.max(0, quotaDays - used), blocked: used >= quotaDays && !foundToday,
    resetsAt: next + 'T00:00:00.000Z', trialEligible };
}
export function projectExtensionQuota(quota: ReturnType<typeof status> | undefined, protocol: string | null) {
  if (!quota || protocol === '2' || quota.remainingDays <= FREE_EXTENSION_DAYS) return quota;
  // The 2.13.0 validator rejects remainingDays > 6, even when access is allowed.
  return { ...quota, remainingDays: FREE_EXTENSION_DAYS };
}
const planFor = (db: Prisma.TransactionClient, userId: string) =>
  db.subscription.findUnique({ where: { userId }, select: {
    plan: true, status: true, stripeCustomerId: true, stripePriceId: true, currentPeriodEnd: true,
  } });
const unlimited = (sub: Awaited<ReturnType<typeof planFor>>) =>
  !!sub && (sub.plan === 'pro' || sub.plan === 'business') && hasPaidAccess(sub);

export async function dailyIdeasExtensionQuota(userId: string, day: string, hasToday = false) {
  if (!extensionQuotaEnabled()) return undefined;
  const sub = await planFor(prisma, userId);
  if (unlimited(sub)) return undefined;
  const { start, next } = extensionQuotaMonth(day);
  // DailyIdea already has a unique account/day key. Only saved results count.
  const [used, limit] = await Promise.all([
    prisma.dailyIdea.count({ where: { userId, date: { gte: start, lt: next } } }),
    extensionFreeDays(prisma, userId, start, next),
  ]);
  return status(used, hasToday, next, !sub?.stripePriceId, limit);
}

export async function popupQuota(userId: string) {
  if (!extensionQuotaEnabled()) return null;
  const { start, next } = extensionQuotaMonth(new Date().toISOString().slice(0, 10));
  const [limit, ideas, videos] = await Promise.all([
    extensionFreeDays(prisma, userId, start, next),
    prisma.dailyIdea.count({ where: { userId, date: { gte: start, lt: next } } }),
    prisma.extensionVideoQuotaDay.count({ where: { userId, day: { gte: start, lt: next } } }),
  ]);
  return { ideas: Math.max(0, limit - ideas), videos: Math.max(0, limit - videos) };
}

type VideoResult = Awaited<ReturnType<typeof readBatchYoutube>>;
type ReturnedVideo = BatchVideo & { observedAt?: string };
type VideoOutput = Omit<VideoResult, 'videos'> & { videos: ReturnedVideo[]; extensionQuota?: ReturnType<typeof status> };

export async function withExtensionVideoQuota(userId: string | undefined, ids: readonly string[], capturedAt: number,
  check: () => void, load: (basic: boolean) => Promise<VideoResult>): Promise<VideoOutput> {
  if (!extensionQuotaEnabled()) return load(false);
  if (!userId) return load(true);
  const day = new Date(capturedAt).toISOString().slice(0, 10), { start, next } = extensionQuotaMonth(day);
  return prisma.$transaction(async tx => {
    check();
    const [owner] = await tx.$queryRawUnsafe<Array<{ id: string }>>('SELECT id FROM users WHERE id=$1 FOR UPDATE', userId);
    check();
    if (owner?.id !== userId) throw Error('Batch quota unavailable');
    const sub = await planFor(tx, userId);
    check();
    if (unlimited(sub)) return load(false);

    const limit = await extensionFreeDays(tx, userId, start, next);
    check();
    const days = await tx.extensionVideoQuotaDay.findMany({
      where: { userId, day: { gte: start, lt: next } }, select: { day: true },
    });
    check();
    const today = days.some(row => row.day === day);
    const quota = status(days.length, today, next, !sub?.stripePriceId, limit);
    if (quota.blocked) {
      const snapshots = await tx.extensionVideoSnapshot.findMany({ where: { userId, videoId: { in: [...ids] } } });
      check();
      const saved: ReturnedVideo[] = snapshots.map(row => ({ ...(row.result as unknown as BatchVideo), observedAt: row.observedAt.toISOString() }));
      // Videos without a saved result still get the basic badge that anonymous
      // visitors receive, so an exhausted Free account never sees less than a
      // signed-out one. Only the advanced metrics are withheld.
      const unseen = ids.filter(id => !saved.some(video => video.videoId === id));
      const basic = unseen.length ? await load(true) : null;
      check();
      const fresh = basic ? basic.videos.filter(video => unseen.includes(video.videoId)) : [];
      const videos = [...saved, ...fresh];
      return {
        videos, missingVideoIds: ids.filter(id => !videos.some(video => video.videoId === id)),
        subscriberEnrichment: videos.every(video => video.subscriberState !== 'unconfirmed') ? 'available' : 'unconfirmed',
        extensionQuota: quota,
      };
    }

    const result = await load(false);
    check();
    if (result.videos.length === 0) return { ...result, extensionQuota: quota };
    if (!today) await tx.extensionVideoQuotaDay.create({ data: { userId, day } });
    const observedAt = new Date(capturedAt);
    for (const video of result.videos) {
      check();
      const values = { observedAt, result: video };
      await tx.extensionVideoSnapshot.upsert({ where: { userId_videoId: { userId, videoId: video.videoId } },
        create: { userId, videoId: video.videoId, ...values }, update: values });
    }
    check();
    return { ...result, extensionQuota: status(days.length + (today ? 0 : 1), true, next, !sub?.stripePriceId, limit) };
  }, { maxWait: 5_000, timeout: 50_000 });
}
