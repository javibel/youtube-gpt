import type { Prisma } from '@prisma/client';
import { DISPOSABLE_DOMAINS } from '@/lib/disposable-domains';
import { CREATOR_REFERRALS_ENABLED } from '@/lib/features';

export const FREE_EXTENSION_DAYS = 6;
const MAX_REFERRAL_DAYS = 30;
export const referralBonusDays = (verifiedInvites: number) =>
  Math.min(MAX_REFERRAL_DAYS, verifiedInvites * FREE_EXTENSION_DAYS);

export function extensionQuotaMonth(day: string) {
  const utc = new Date(day + 'T00:00:00Z');
  const next = new Date(Date.UTC(utc.getUTCFullYear(), utc.getUTCMonth() + 1, 1));
  return { start: day.slice(0, 7) + '-01', next: next.toISOString().slice(0, 10) };
}

export function countVerifiedInvites(db: Prisma.TransactionClient, code: string, start: string, next: string) {
  return db.user.count({
    where: {
      referredBy: code,
      // The legacy paid-conversion program wrote an independent timestamp.
      referralRewardedAt: { gte: new Date(start), lt: new Date(next), equals: db.user.fields.emailVerified },
    },
  });
}

export async function extensionFreeDays(db: Prisma.TransactionClient, userId: string, start: string, next: string) {
  if (!CREATOR_REFERRALS_ENABLED) return FREE_EXTENSION_DAYS;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { referralCode: true, referralRewardedAt: true, emailVerified: true },
  });
  const verifiedAt = user?.emailVerified?.getTime();
  const invitedDays = verifiedAt === user?.referralRewardedAt?.getTime() && verifiedAt !== undefined
    && verifiedAt >= Date.parse(start) && verifiedAt < Date.parse(next) ? FREE_EXTENSION_DAYS : 0;
  const bonusDays = user?.referralCode ? referralBonusDays(await countVerifiedInvites(db, user.referralCode, start, next)) : 0;
  return FREE_EXTENSION_DAYS + invitedDays + bonusDays;
}

const verificationTime = "timezone('UTC', statement_timestamp())";
export const referralDisposableDomains = [...DISPOSABLE_DOMAINS];

// Both verification paths update the same account and stamp both columns in
// the same statement. Callers must lock/guard unverified accounts before use.
// The only interpolation is a fixed positional SQL parameter selected in code.
export function verifiedCreatorReferralAssignments(domains: '$2' | '$3') {
  return `"emailVerified" = ${verificationTime},
    "referralRewardedAt" = CASE WHEN ${CREATOR_REFERRALS_ENABLED}
      AND u."referralRewardedAt" IS NULL
      AND NOT (split_part(lower(u.email), '@', 2) = ANY(${domains}::text[]))
      AND EXISTS (
        SELECT 1 FROM users AS inviter
        WHERE inviter."referralCode" = u."referredBy" AND inviter.id <> u.id
          AND inviter."emailVerified" IS NOT NULL
          AND lower(inviter.email) <> lower(u.email)
          AND NOT (split_part(lower(inviter.email), '@', 2) = ANY(${domains}::text[]))
      ) THEN ${verificationTime} ELSE u."referralRewardedAt" END`;
}

export async function verifyGoogleCreatorAccount(db: Prisma.TransactionClient, userId: string) {
  await db.$executeRawUnsafe(
    `UPDATE users AS u SET ${verifiedCreatorReferralAssignments('$2')}
     WHERE u.id = $1 AND u."emailVerified" IS NULL`,
    userId, referralDisposableDomains,
  );
}
