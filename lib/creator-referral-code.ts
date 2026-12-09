import { CREATOR_REFERRALS_ENABLED } from '@/lib/features';

export const CREATOR_REFERRAL_COOKIE = 'ytv_ref';
export const CREATOR_REFERRAL_MAX_AGE = 30 * 24 * 60 * 60;

export function creatorReferralCode(value: unknown): string | undefined {
  if (!CREATOR_REFERRALS_ENABLED || typeof value !== 'string') return undefined;
  const code = value.trim().toLowerCase();
  return /^[a-f0-9]{8}$/.test(code) ? code : undefined;
}
