import { randomUUID } from 'node:crypto';
import { extensionQuotaEnabled, projectExtensionQuota, withExtensionVideoQuota } from '@/lib/extension-free-quota';
import { NextResponse } from 'next/server';
import { authorizeExtensionBatch, checkExtensionBatch, runExtensionBatch, validBatchKey, extensionBatchMeta } from '@/lib/extension-video-batch-native-authorization';
import { readBatchYoutube, readBatchInputBody } from '@/lib/extension-video-batch-youtube';
import { trackExtensionQuotaUse } from '@/lib/monetization-funnel';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
async function nativePOST(request: Request) {
  const capturedAt = Date.now(), deadline = performance.now() + 55_000, transport = new AbortController();
  let retired = false, rejectWait!: (e: Error) => void, nativeCheck: (() => void) | undefined;
  const stopped = new Promise<never>((_, reject) => { rejectWait = reject; }); void stopped.catch(() => {});
  const retire = () => { if (!retired) { retired = true; transport.abort(); rejectWait(Error('Batch unconfirmed')); } };
  const timer = setTimeout(retire, 55_000); request.signal.addEventListener('abort', retire, { once: true });
  const check = () => { if (request.signal.aborted || performance.now() >= deadline) retire(); if (retired) throw Error('Batch unconfirmed'); nativeCheck?.(); };
  const run = async <T,>(operation: () => Promise<T>) => { check(); const producer = Promise.resolve().then(() => { check(); return operation(); }); const result = await Promise.race([producer, stopped]); check(); return result; };
  const key = request.headers.get('idempotency-key');
  const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  try {
    if (!validBatchKey(key)) return json({ code: 'invalid_operation_key', operationKey: key }, 400);
    const original = await run(() => authorizeExtensionBatch(request));
    if (!original) return json({ code: 'not_logged_in', operationKey: key }, 401);
    nativeCheck = () => checkExtensionBatch(original); check();
    const body: unknown = await run(() => readBatchInputBody(request, check));
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ code: 'invalid_video_input', operationKey: key }, 400);
    const { videoIds } = body as Record<string, unknown>;
    if (!Array.isArray(videoIds) || videoIds.length<1 || videoIds.length>50 || videoIds.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(id)) || new Set(videoIds).size!==videoIds.length) return json({ code: 'invalid_video_input', operationKey: key }, 400);
    const ids=Object.freeze([...videoIds]) as readonly string[];
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    if (!apiKey) return json({ code: 'batch_configuration_unavailable', operationKey: key }, 503);
    const meta=extensionBatchMeta(original);
    const result = await run(() => runExtensionBatch(original, key, check, ownCheck => withExtensionVideoQuota(meta.userId, ids, capturedAt, ownCheck, async basic => {
      ownCheck();
      const result = await readBatchYoutube(ids, apiKey, capturedAt, ownCheck, transport.signal, basic);
      ownCheck(); return result;
    })));
    check();
    const protocol = request.headers.get('x-ytv-extension-quota');
    const quotaAware = protocol === '1' || protocol === '2';
    const quota = quotaAware ? projectExtensionQuota(result?.extensionQuota, protocol) : undefined;
    const videos = result && !quotaAware && result.extensionQuota?.blocked ? [] : result?.videos;
    const missing = result && !quotaAware && result.extensionQuota?.blocked ? ids : result?.missingVideoIds;
    const response = result===null ? json({code:'rate_limited',operationKey:key},429) : json({videos,missingVideoIds:missing,requestedVideoIds:ids,operationKey:key,expiresAt:Math.min(capturedAt+55_000,meta.expires),observedAt:new Date(capturedAt).toISOString(),mode:meta.mode,...(meta.mode==='public' && extensionQuotaEnabled() ? { basicOnly:true } : {}),...(quota ? { extensionQuota: quota } : {}),dataQuality:{source:'youtube-batch-response',freshness:'unconfirmed',velocity:'lifetime-average',subscriberEnrichment:result.subscriberEnrichment}});
    check();
    if (meta.userId && result?.extensionQuota) {
      trackExtensionQuotaUse(meta.userId, 'video-batch', result.extensionQuota, !result.extensionQuota.blocked && result.videos.length > 0);
    }
    return response;
  } catch { return json({ code: 'batch_unconfirmed', operationKey: key }, 503); }
  finally { clearTimeout(timer); request.signal.removeEventListener('abort', retire); }
}

export async function POST(request: Request) {
  // Extensión publicada (v2.11.1) sin cabeceras nuevas → handler anterior. Ver lib/extension-legacy/detect.ts
  if (!request.headers.has('idempotency-key') && !request.headers.has('x-ytv-read-ref')) {
    if (extensionQuotaEnabled()) {
      const headers = new Headers(request.headers);
      headers.set('idempotency-key', randomUUID());
      return nativePOST(new Request(request, { headers }));
    }
    const legacy = await import('@/lib/extension-legacy/video-batch');
    return legacy.POST(request as Parameters<typeof legacy.POST>[0]);
  }
  return nativePOST(request);
}
