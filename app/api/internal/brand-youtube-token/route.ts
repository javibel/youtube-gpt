import { createHash, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getAccessToken } from '@/lib/youtube-auth';

// Short-lived access token for the YTubViral brand channel only, so the local
// agent can upload Shorts without holding the refresh token.
const BRAND_CHANNEL_ID = 'UCJRHgR85XmRSZ2m-h4SqAgQ';

function reply(status: number, body: object = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

export async function POST(request: Request) {
  const secret = process.env.CAMPAIGN_LINK_SECRET?.trim();
  if (!secret) return reply(503);
  const auth = request.headers.get('authorization') || '';
  if (!timingSafeEqual(digest(auth), digest('Bearer ' + secret))) return reply(401);

  const row = await prisma.youtubeToken.findFirst({
    where: { channelId: BRAND_CHANNEL_ID },
    orderBy: { updatedAt: 'desc' },
    select: { userId: true },
  });
  if (!row) return reply(404);
  const accessToken = await getAccessToken(row.userId);
  if (!accessToken) return reply(502);
  return reply(200, { accessToken, channelId: BRAND_CHANNEL_ID });
}
