import { trackWebUpgrade } from '@/lib/monetization-funnel-client';
import { checkoutURL, type CheckoutPlan } from '@/lib/checkout-contract';

export type CheckoutOwner = Readonly<{ userId: string; email: string }>;
export type { CheckoutPlan } from '@/lib/checkout-contract';
export type CheckoutReceipt = Readonly<{ userId: string; email: string; key: string; plan: CheckoutPlan; lang: 'es' | 'en'; mode: 'stripe'; url: string }>;
export type CheckoutOutcome = { status: 'confirmed'; receipt: CheckoutReceipt } | { status: 'unconfirmed' };
export interface CheckoutAttempt { readonly owner: CheckoutOwner; readonly key: string; readonly plan: CheckoutPlan; readonly lang: 'es' | 'en'; readonly original: Promise<CheckoutOutcome>; readonly waiter: Promise<CheckoutOutcome>; readonly pending: boolean }
type RecordState = { pending: boolean; expiresAt: number; outcome?: CheckoutOutcome };
const attempts = new Map<string, CheckoutAttempt>(), records = new WeakMap<CheckoutAttempt, RecordState>();
const identity = (owner: CheckoutOwner) => 'ytubviral:profile-checkout:' + JSON.stringify([owner.userId, owner.email]);
const id = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,128}$/.test(v);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const uncertain = (): CheckoutOutcome => Object.freeze({ status: 'unconfirmed' });
const retentionMs = 35 * 60_000;

function clearMarker(scope: string, marker: string) {
  try { if (sessionStorage.getItem(scope) === marker) sessionStorage.removeItem(scope); } catch {}
}
export const retainedCheckout = (owner: CheckoutOwner) => {
  const scope = identity(owner), attempt = attempts.get(scope);
  if (attempt && records.get(attempt)!.expiresAt <= Date.now()) {
    attempts.delete(scope);
    return undefined;
  }
  return attempt;
};
export function trustedCheckoutOutcome(a: CheckoutAttempt): CheckoutOutcome | undefined {
  return retainedCheckout(a.owner) === a ? records.get(a)?.outcome : undefined;
}
export function checkoutRetryDelay(owner: CheckoutOwner): number {
  const scope = identity(owner), attempt = retainedCheckout(owner);
  const local = attempt ? records.get(attempt)! : undefined;
  if (local?.pending || local?.outcome?.status === 'confirmed') return local.expiresAt - Date.now();
  try {
    const marker = sessionStorage.getItem(scope);
    if (!marker) return 0;
    const expiresAt = Number(marker.split(':')[0]);
    const delay = expiresAt - Date.now();
    if (Number.isFinite(delay) && delay > 0 && delay <= retentionMs) return delay;
    clearMarker(scope, marker);
  } catch {}
  return 0;
}
export const checkoutBlocked = (owner: CheckoutOwner) => checkoutRetryDelay(owner) > 0;

function receipt(value: unknown, a: CheckoutAttempt): CheckoutReceipt | null {
  if (!object(value) || value.userId !== a.owner.userId || value.email !== a.owner.email || value.key !== a.key
      || value.plan !== a.plan || value.lang !== a.lang || value.mode !== 'stripe' || !checkoutURL(value.url)) return null;
  return Object.freeze({ userId: a.owner.userId, email: a.owner.email, key: a.key, plan: a.plan, lang: a.lang, mode: 'stripe', url: value.url });
}
// Read only the checkout response body. A timeout does not cancel its POST or prove payment. 8192 bytes cover the bounded receipt.
async function checkoutBody(response: Response, canConsume: () => boolean): Promise<unknown> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined, done = false;
  try {
    if (!canConsume() || response.status !== 200 || response.ok !== true || response.redirected
      || response.url && response.url !== new URL('/api/stripe/checkout', window.location.origin).href
      || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
      || !response.body) throw Error('Stripe checkout response unavailable');
    reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let raw = '', bytes = 0, chunks = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) { done = true; break; }
      if (!(part.value instanceof Uint8Array) || ++chunks > 256 || (bytes += part.value.byteLength) > 8192)
        throw Error('Stripe checkout response unavailable');
      raw += decoder.decode(part.value, { stream: true });
    }
    raw += decoder.decode();
    return JSON.parse(raw) as unknown;
  } finally {
    // Join this body's own cleanup. It cannot undo the POST, acknowledge the
    // checkout, remove the marker or recover another original's authority.
    try { if (!done) await (reader ? reader.cancel() : response.body?.cancel()); }
    catch { /* Private cleanup failure remains unconfirmed. */ }
    finally { reader?.releaseLock(); }
  }
}
function bounded(original: Promise<CheckoutOutcome>, deadline: number): Promise<CheckoutOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (async () => {
    try {
      const result = await Promise.race([original, new Promise<CheckoutOutcome>(resolve => { timer = setTimeout(() => resolve(uncertain()), Math.max(0, deadline - performance.now())); })]);
      return performance.now() >= deadline ? uncertain() : result;
    } finally { clearTimeout(timer); }
  })();
}
export function observeCheckoutOriginal(a: CheckoutAttempt): Promise<CheckoutOutcome> {
  if (attempts.get(identity(a.owner)) !== a || !records.has(a)) return Promise.resolve(uncertain());
  return bounded(a.original, performance.now() + 60_000);
}
export function beginCheckout(owner: CheckoutOwner, plan: CheckoutPlan, lang: 'es' | 'en', canConsume: () => boolean): CheckoutAttempt | null {
  if (!id(owner.userId) || typeof owner.email !== 'string' || !owner.email || owner.email.length > 320
      || !['monthly', 'yearly', 'business_monthly', 'business_yearly'].includes(plan) || !['es', 'en'].includes(lang)
      || !canConsume() || checkoutBlocked(owner)) return null;
  let key: string; try { key = crypto.randomUUID(); if (!id(key)) return null; } catch { return null; }
  const own = Object.freeze({ userId: owner.userId, email: owner.email }), scope = identity(own), body = JSON.stringify({ plan, lang });
  const expiresAt = Date.now() + retentionMs, marker = expiresAt + ':' + key;
  try { sessionStorage.setItem(scope, marker); } catch { /* The server serializes all requests for this account. */ }
  const state: RecordState = { pending: true, expiresAt }, a = { owner: own, key, plan, lang } as CheckoutAttempt;
  records.set(a, state); attempts.set(scope, a);
  const deadline = performance.now() + 60_000;
  const original = Promise.resolve().then(async (): Promise<CheckoutOutcome> => {
    try {
      if (performance.now() >= deadline || !canConsume()) return uncertain();
      trackWebUpgrade('checkout_requested', 'checkout');
      const response = await fetch('/api/stripe/checkout', { method: 'POST', cache: 'no-store', redirect: 'error', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body });
      const value: unknown = await checkoutBody(response, canConsume);
      if (performance.now() >= deadline || !canConsume() || !state.pending) return uncertain();
      const accepted = response.ok && response.status === 200 ? receipt(value, a) : null;
      return accepted ? Object.freeze({ status: 'confirmed', receipt: accepted }) : uncertain();
    } catch { return uncertain(); }
  }).then(result => {
    state.pending = false;
    state.outcome = result;
    if (result.status === 'unconfirmed') clearMarker(scope, marker);
    return result;
  });
  const waiter = bounded(original, deadline).then(result => {
    if (result.status === 'unconfirmed') {
      state.pending = false;
      state.outcome = result;
      clearMarker(scope, marker);
    }
    return result;
  });
  Object.defineProperties(a, { original: { value: original }, waiter: { value: waiter }, pending: { get: () => state.pending } });
  return Object.freeze(a);
}
