import { NextResponse } from 'next/server';
import { getExtensionUser } from './auth';
import { dailyIdeasExtensionQuota } from '@/lib/extension-free-quota';
import { prisma } from '@/lib/prisma';
import { trackExtensionQuotaUse } from '@/lib/monetization-funnel';

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const ext = await getExtensionUser(request);
  if (!ext) return NextResponse.json({ error: 'not_logged_in' }, { status: 401 });

  const day = todayUTC();
  const idea = await prisma.dailyIdea.findUnique({
    where: { userId_date: { userId: ext.user.id, date: day } },
  });

  if (!idea) {
    // Distinguish "no channel connected" from "connected, today's batch not generated yet"
    // so the extension shows the right message (was wrongly telling connected users to connect).
    const yt = await prisma.youtubeToken.findUnique({
      where: { userId: ext.user.id },
      select: { channelId: true },
    });
    const extensionQuota = yt?.channelId ? await dailyIdeasExtensionQuota(ext.user.id, day) : undefined;
    if (!extensionQuota) return NextResponse.json({ ideas: null, channelConnected: !!yt?.channelId });
    const saved = extensionQuota.blocked
      ? await prisma.dailyIdea.findFirst({ where: { userId: ext.user.id, date: { lt: day } }, orderBy: { date: 'desc' } })
      : null;
    trackExtensionQuotaUse(ext.user.id, 'daily-ideas', extensionQuota, false);
    return NextResponse.json({ ideas: saved?.ideas ?? null, date: saved?.date ?? null, channelConnected: true, extensionQuota });
  }

  const extensionQuota = await dailyIdeasExtensionQuota(ext.user.id, idea.date, true);
  trackExtensionQuotaUse(ext.user.id, 'daily-ideas', extensionQuota, Array.isArray(idea.ideas) && idea.ideas.length > 0);
  return NextResponse.json({ ideas: idea.ideas, date: idea.date, channelConnected: true, ...(extensionQuota ? {extensionQuota} : {}) });
}
