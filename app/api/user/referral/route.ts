import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { randomBytes } from 'node:crypto';
import { CREATOR_REFERRALS_ENABLED } from '@/lib/features';
import { countVerifiedInvites, extensionQuotaMonth, referralBonusDays } from '@/lib/creator-referrals';

// GET — return user's referral code + stats
export async function GET() {
  if (!CREATOR_REFERRALS_ENABLED) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const id = session.user.id;
  const user = await prisma.user.findUnique({ where: { id }, select: { referralCode: true, emailVerified: true } });
  if (!user?.emailVerified) return NextResponse.json({ error: 'verification_required' }, { status: 403 });
  let code = user.referralCode;
  if (!code) {
    // A concurrent request can allocate the code first. Only a null code may change.
    for (let attempt = 0; attempt < 3 && !code; attempt++) {
      try {
        await prisma.user.updateMany({ where: { id, referralCode: null }, data: { referralCode: randomBytes(4).toString('hex') } });
      } catch (error) {
        if (!(error && typeof error === 'object' && 'code' in error && error.code === 'P2002')) throw error;
      }
      code = (await prisma.user.findUnique({ where: { id }, select: { referralCode: true } }))?.referralCode ?? null;
    }
  }
  if (!code) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  const { start, next } = extensionQuotaMonth(new Date().toISOString().slice(0, 10));
  const referrals = await countVerifiedInvites(prisma, code, start, next);

  return NextResponse.json({
    url: `https://ytubviral.com/extension?ref=${encodeURIComponent(code)}`,
    referrals,
    bonusDays: referralBonusDays(referrals),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
