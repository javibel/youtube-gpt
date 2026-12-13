import { createHash, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { signUnsubscribe } from '@/lib/email-token';

function reply(status: number, body: object = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

async function readIds(request: Request): Promise<string[]> {
  const reader = request.body?.getReader();
  if (!reader) throw Error();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 72 * 1024) {
      void reader.cancel().catch(() => {});
      throw Error();
    }
    chunks.push(value);
  }
  const ids = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.userIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 ||
      !ids.every(id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id))) {
    throw Error();
  }
  return [...new Set<string>(ids)];
}

export async function POST(request: Request) {
  const secret = process.env.CAMPAIGN_LINK_SECRET?.trim();
  if (!secret) return reply(503);
  const auth = request.headers.get('authorization') || '';
  if (!timingSafeEqual(digest(auth), digest('Bearer ' + secret))) return reply(401);
  if (!(process.env.EMAIL_TOKEN_SECRET || process.env.NEXTAUTH_SECRET)?.trim()) return reply(503);

  let ids: string[];
  try {
    ids = await readIds(request);
  } catch {
    return reply(400);
  }
  try {
    const users = await prisma.user.findMany({
      where: { id: { in: ids } }, select: { id: true },
    });
    const links = Object.fromEntries(users.map(({ id }) =>
      [id, 'https://ytubviral.com/api/email/unsubscribe?token=' + signUnsubscribe(id)]));
    return reply(200, { links });
  } catch {
    return reply(503);
  }
}
