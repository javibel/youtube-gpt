import { isIP, SocketAddress } from 'node:net';
import { prisma } from '@/lib/prisma';

const GLOBAL_LIMIT = 100;
const IP_LIMIT = 3;
class LimitReached extends Error {}

function visitorKey(request: Request) {
  // The ingress must overwrite X-Real-IP. Never take a client-supplied list
  // of forwarded addresses, a cookie, or a request body field as identity.
  const raw = request.headers.get('x-real-ip');
  if (!raw || raw.length > 45 || raw.includes('%') || !isIP(raw)) {
    throw new Error('Public title quota unavailable');
  }
  const ip = isIP(raw) === 6
    ? new SocketAddress({ family: 'ipv6', address: raw }).address.replace(/^::ffff:/, '')
    : raw;
  return `public-titles:ip:${ip}`;
}

export async function reserveTitleTrial(request: Request): Promise<boolean> {
  const visitor = visitorKey(request);
  try {
    return await prisma.$transaction(async tx => {
      // NOW() is stable throughout this transaction, including midnight.
      async function take(key: string, limit: number) {
        const rows = await tx.$queryRaw<{ hits: number }[]>`
          INSERT INTO rate_limits (key, hits, window_start)
          VALUES (${key}, 1, date_trunc('day', NOW() AT TIME ZONE 'Europe/Madrid'))
          ON CONFLICT (key) DO UPDATE SET
            hits = CASE WHEN rate_limits.window_start < excluded.window_start
                        THEN 1 ELSE rate_limits.hits + 1 END,
            window_start = excluded.window_start
          WHERE rate_limits.window_start < excluded.window_start
             OR (rate_limits.window_start = excluded.window_start AND rate_limits.hits BETWEEN 1 AND ${limit - 1})
          RETURNING hits`;
        if (rows.length === 0) throw new LimitReached();
        const hits = rows[0]?.hits;
        if (rows.length !== 1 || !Number.isSafeInteger(hits) || hits < 1 || hits > limit) {
          throw new Error('Invalid public title quota receipt');
        }
        return hits;
      }

      // Lock the global row first on every instance. A denied IP rolls back
      // this increment. Once full, no further visitor keys can be added.
      if (await take('public-titles:global', GLOBAL_LIMIT) === 1) {
        await tx.$executeRaw`
          DELETE FROM rate_limits WHERE key LIKE 'public-titles:ip:%'
          AND window_start < date_trunc('day', NOW() AT TIME ZONE 'Europe/Madrid')`;
      }
      await take(visitor, IP_LIMIT);
      return true;
    });
  } catch (error) {
    if (error instanceof LimitReached) return false;
    throw error;
  }
}
