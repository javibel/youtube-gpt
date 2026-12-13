import { NextResponse } from 'next/server';
import { authorizeExtensionMe, checkExtensionMe, readExtensionMe, validExtensionReadRef } from '@/lib/extension-me-native-authorization';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;
async function nativeGET(request: Request) {
  const deadline = performance.now() + 25_000;
  let retired = false, rejectWait!: (error: Error) => void;
  let nativeCheck: (() => void) | undefined;
  const stopped = new Promise<never>((_, reject) => { rejectWait = reject; });
  void stopped.catch(() => {});
  const retire = () => { if (!retired) { retired = true; rejectWait(Error('Extension identity unconfirmed')); } };
  const timer = setTimeout(retire, 25_000);
  request.signal.addEventListener('abort', retire, { once: true });
  const check = () => { if (request.signal.aborted || performance.now() >= deadline) retire(); if (retired) throw Error('Extension identity unconfirmed'); nativeCheck?.(); };
  const run = async <T,>(operation: () => Promise<T>) => {
    check(); const original = Promise.resolve().then(() => { check(); return operation(); });
    const value = await Promise.race([original, stopped]); check(); return value;
  };
  const readRef = request.headers.get('x-ytv-read-ref');
  const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  try {
    if (!validExtensionReadRef(readRef)) return json({ code: 'invalid_read_ref' }, 400);
    const original = await run(() => authorizeExtensionMe(request));
    if (!original) return json({ code: 'extension_unauthorized', readRef }, 401);
    nativeCheck = () => checkExtensionMe(original);
    check();
    const result = await run(() => readExtensionMe(original, readRef, check));
    if (!result.isPro && request.headers.get('x-ytv-popup-quota') === '1') {
      const { popupQuota } = await import('@/lib/extension-free-quota');
      const quota = await run(() => popupQuota(result.userId));
      check(); return json({ ...result, quota });
    }
    check(); const response = json(result); check(); return response;
  } catch { return json({ code: 'extension_identity_unconfirmed', readRef }, 503); }
  finally { clearTimeout(timer); request.signal.removeEventListener('abort', retire); }
}

export async function GET(request: Request) {
  // Extensión publicada (v2.11.1) sin cabeceras nuevas → handler anterior. Ver lib/extension-legacy/detect.ts
  if (!request.headers.has('idempotency-key') && !request.headers.has('x-ytv-read-ref')) {
    const legacy = await import('@/lib/extension-legacy/me');
    return legacy.GET(request as Parameters<typeof legacy.GET>[0]);
  }
  return nativeGET(request);
}
