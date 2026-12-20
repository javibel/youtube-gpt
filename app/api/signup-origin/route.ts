import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { rateLimitRequest } from '@/lib/rate-limit-db';
import { originLanding, originReferrer } from '@/lib/signup-origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NEW_ACCOUNT_MS = 30 * 60_000;

// Google creates the account inside the OAuth callback, where the visitor's
// entry page is unknown. The browser reports it right after; only a just-created
// account's empty fields are ever filled, so existing users are never rewritten.
export async function POST(req: NextRequest) {
  try {
    const id = (await auth())?.user?.id;
    if (!id) return NextResponse.json({ ok: false }, { status: 401 });
    if (!await rateLimitRequest(req, 'signup-origin', 10, 1)) return NextResponse.json({ ok: true });
    const body = await req.json().catch(() => null);
    const signupLandingPage = originLanding(body?.landing);
    const signupReferrer = originReferrer(body?.referrer, req.nextUrl.hostname);
    const createdAt = { gte: new Date(Date.now() - NEW_ACCOUNT_MS) };
    if (signupLandingPage) {
      await prisma.user.updateMany({ where: { id, createdAt, signupLandingPage: null }, data: { signupLandingPage } });
    }
    if (signupReferrer) {
      await prisma.user.updateMany({ where: { id, createdAt, signupReferrer: null }, data: { signupReferrer } });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
