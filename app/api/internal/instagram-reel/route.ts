import { createHash, timingSafeEqual } from 'node:crypto';
import { del } from '@vercel/blob';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { instagramConnectUrl, instagramToken } from '@/lib/instagram-token';

// Publishes our own vertical videos as Instagram Reels. The caller drives one
// step per request (upload token -> container -> status -> publish), so no
// request waits for Instagram to process a video.
export const maxDuration = 60;
const GRAPH = 'https://graph.instagram.com/v19.0';
const MAX_BYTES = 60 * 1024 * 1024;

function reply(status: number, body: object = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function digest(value: string) {
  return createHash('sha256').update(value).digest();
}
const isId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,32}$/.test(value);

export async function POST(request: Request) {
  const secret = process.env.CAMPAIGN_LINK_SECRET?.trim();
  if (!secret) return reply(503);
  const auth = request.headers.get('authorization') || '';
  if (!timingSafeEqual(digest(auth), digest('Bearer ' + secret))) return reply(401);

  const input = await request.json().catch(() => null);
  if (!input || typeof input !== 'object') return reply(400);
  if (input.action === 'connect-url') return reply(200, { url: instagramConnectUrl() });

  const account = process.env.INSTAGRAM_ACCOUNT_ID?.trim();
  const { token, proof } = await instagramToken();
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  const store = blobToken?.match(/^vercel_blob_rw_([a-zA-Z0-9]+)_/)?.[1]?.toLowerCase();
  if (!account || !token || !blobToken || !store) return reply(503);

  const credentials: Record<string, string> = {
    access_token: token,
    ...(proof ? { appsecret_proof: proof } : {}),
  };
  const graph = async (method: 'GET' | 'POST', path: string, fields: Record<string, string>) => {
    const url = `${GRAPH}/${path}` + (method === 'GET' ? `?${new URLSearchParams({ ...fields, ...credentials })}` : '');
    try {
      const response = await fetch(url, {
        method,
        cache: 'no-store',
        signal: AbortSignal.timeout(45_000),
        ...(method === 'POST'
          ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, ...credentials }) }
          : {}),
      });
      const data = await response.json();
      if (response.ok && !data?.error) return reply(200, pick(data));
      // Only Meta's numeric code and message: never the URL, which carries the token.
      return reply(502, { code: data?.error?.code, subcode: data?.error?.error_subcode, message: String(data?.error?.message ?? '').replaceAll(token, '***').slice(0, 300) });
    } catch {
      return reply(502, { message: 'no_response' });
    }
  };

  const videoUrl = typeof input.videoUrl === 'string' ? input.videoUrl : '';
  const ownVideo = new RegExp(`^https://${store}\\.public\\.blob\\.vercel-storage\\.com/reels/[a-z0-9_-]{1,60}\\.mp4$`, 'i').test(videoUrl);

  switch (input.action) {
    case 'recent':
      return graph('GET', `${account}/media`, { fields: 'id,caption,permalink,timestamp,media_product_type', limit: '50' });
    case 'upload-token': {
      if (typeof input.name !== 'string' || !/^[a-z0-9_]{1,40}$/.test(input.name)) return reply(400);
      const pathname = `reels/${input.name}.mp4`;
      const clientToken = await generateClientTokenFromReadWriteToken({
        token: blobToken,
        pathname,
        allowedContentTypes: ['video/mp4'],
        maximumSizeInBytes: MAX_BYTES,
        validUntil: Date.now() + 10 * 60_000,
        addRandomSuffix: true,
      });
      return reply(200, { clientToken, pathname });
    }
    case 'create': {
      const caption = typeof input.caption === 'string' ? input.caption.trim() : '';
      if (!ownVideo || !caption || caption.length > 2200) return reply(400);
      return graph('POST', `${account}/media`, { media_type: 'REELS', video_url: videoUrl, caption, share_to_feed: 'true' });
    }
    case 'status':
      return isId(input.id) ? graph('GET', input.id, { fields: 'id,status_code,status' }) : reply(400);
    case 'publish':
      return isId(input.id) ? graph('POST', `${account}/media_publish`, { creation_id: input.id }) : reply(400);
    case 'cleanup':
      if (!ownVideo) return reply(400);
      await del(videoUrl, { token: blobToken });
      return reply(200, { deleted: true });
    default:
      return reply(400);
  }
}

// Drops pagination links, which embed the access token.
function pick(data: Record<string, unknown>) {
  const { id, status_code, status, data: items } = data;
  return { id, status_code, status, ...(Array.isArray(items) ? { items } : {}) };
}
