import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';

// The brand account's own Instagram token. It is obtained by OAuth on our
// callback, sealed in the database and refreshed long before its 60 days end,
// so nobody has to copy it by hand again.
const NAME = 'instagram-brand';
const APP_ID = '1290699529863328'; // public Instagram app ID
const SCOPE = 'instagram_business_basic,instagram_business_content_publish';
export const INSTAGRAM_REDIRECT = 'https://ytubviral.com/api/instagram/callback';
const REFRESH_WHEN_UNDER_MS = 45 * 86_400_000;
const PANEL_TOKEN_SECONDS = 59 * 86_400; // the panel issues 60-day tokens without saying so
const STATE_TTL_MS = 24 * 3_600_000; // the link is sent to the owner, who may open it later

function key(purpose: string) {
  const secret = (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET)?.trim();
  if (!secret) throw new Error('instagram_token_unconfigured');
  return Buffer.from(hkdfSync('sha256', secret, '', `ytubviral:${purpose}`, 32));
}
function seal(value: string) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key('service-credentials'), iv);
  cipher.setAAD(Buffer.from(NAME));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}
function open(sealed: string) {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key('service-credentials'), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(NAME));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
/** The app secret the owner pastes, sealed for a short-lived cookie: it only has to survive the trip to Instagram and back. */
export const SECRET_COOKIE = 'ig_app_secret';
export const sealAppSecret = (secret: string) => encodeURIComponent(seal(secret));
export function openAppSecret(cookies: string | null) {
  const value = cookies?.match(new RegExp(`(?:^|;\\s*)${SECRET_COOKIE}=([^;]+)`))?.[1];
  try { return value ? open(decodeURIComponent(value)) : undefined; } catch { return undefined; }
}
const sign = (value: string) => createHmac('sha256', key('instagram-oauth-state')).update(value).digest('hex');

export function instagramConnectUrl() {
  const payload = `${Date.now() + STATE_TTL_MS}.${randomBytes(16).toString('hex')}`;
  return 'https://www.instagram.com/oauth/authorize?' + new URLSearchParams({
    client_id: APP_ID, redirect_uri: INSTAGRAM_REDIRECT, response_type: 'code', scope: SCOPE, state: `${payload}.${sign(payload)}`,
  });
}
export function validInstagramState(state: string | null) {
  const match = state?.match(/^((\d{13})\.[0-9a-f]{32})\.([0-9a-f]{64})(?:#_?)?$/);
  if (!match || Number(match[2]) < Date.now()) return false;
  return timingSafeEqual(Buffer.from(match[3]), Buffer.from(sign(match[1])));
}

const call = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  return response.json();
};
async function save(token: string, expiresIn: number) {
  const data = { sealed: seal(token), expiresAt: new Date(Date.now() + expiresIn * 1000) };
  await prisma.serviceCredential.upsert({ where: { name: NAME }, create: { name: NAME, ...data }, update: data });
}

// Instagram's own explanation (never our request), so the owner can read it out to us.
const detail = (body: { error_message?: string; error_type?: string; error?: { message?: string } } | null) => String(body?.error_message ?? body?.error?.message ?? body?.error_type ?? 'sin detalle').replace(/[^\p{L}\p{N} .,:;_()'-]/gu, '').slice(0, 160);

/** Exchanges the callback code and stores the token, only for our own account. Returns the failing step and Instagram's reason. */
export async function connectInstagram(code: string, pasted?: string): Promise<string> {
  const secret = (pasted || process.env.INSTAGRAM_APP_SECRET || process.env.META_APP_SECRET)?.trim();
  const expected = process.env.INSTAGRAM_ACCOUNT_ID?.trim();
  if (!secret || !expected) return 'secret';
  // Instagram appends "#_", which some phones hand back as part of the code.
  const clean = code.replace(/#_?$/, '');
  const exchange = (redirect_uri: string) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ client_id: APP_ID, client_secret: secret, grant_type: 'authorization_code', redirect_uri, code: clean })) form.append(name, value);
    return call('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form });
  };
  const short = await exchange(INSTAGRAM_REDIRECT);
  const first = short?.access_token ?? short?.data?.[0]?.access_token;
  if (!first) return `code (${detail(short)})`; // even a rejected exchange spends the code
  const long = await call('https://graph.instagram.com/access_token?' + new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: secret, access_token: first }));
  if (!long?.access_token || !(long.expires_in > 0)) return `exchange (${detail(long)})`;
  const me = await call('https://graph.instagram.com/v19.0/me?' + new URLSearchParams({ fields: 'id,user_id,username', access_token: long.access_token }));
  if (String(me?.user_id) !== expected && String(me?.id) !== expected) return me?.username ? `account (@${me.username})` : `account (${detail(me)})`;
  await save(long.access_token, long.expires_in);
  return 'ok';
}

/** Stores a 60-day token issued by Meta's panel, only if it works and is our own account's. */
export async function adoptInstagramToken(token: string): Promise<string> {
  const expected = process.env.INSTAGRAM_ACCOUNT_ID?.trim();
  if (!expected) return 'cuenta sin configurar';
  const me = await call('https://graph.instagram.com/v19.0/me?' + new URLSearchParams({ fields: 'id,user_id,username', access_token: token }));
  if (String(me?.user_id) !== expected && String(me?.id) !== expected) return me?.username ? 'es de otra cuenta, no de ytubviral' : detail(me);
  await save(token, PANEL_TOKEN_SECONDS);
  return 'ok';
}

export async function instagramToken(): Promise<{ token: string | undefined; proof: string | undefined }> {
  const row = await prisma.serviceCredential.findUnique({ where: { name: NAME } });
  if (!row || row.expiresAt.getTime() < Date.now()) {
    // A token pasted from Meta's panel: adopt it once it proves to be ours, so it renews itself from then on.
    const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
    const result = token && await adoptInstagramToken(token).catch(() => 'error');
    if (result !== 'ok') console.error('[instagram-token] panel token rejected', result);
    return { token, proof: undefined };
  }
  let token = open(row.sealed);
  const left = row.expiresAt.getTime() - Date.now();
  // Instagram only refreshes tokens older than 24 h, always true under 45 of 60 days.
  if (left > 0 && left < REFRESH_WHEN_UNDER_MS) {
    const next = await call('https://graph.instagram.com/refresh_access_token?' + new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token })).catch(() => null);
    if (next?.access_token && next.expires_in > 0) { token = next.access_token; await save(token, next.expires_in); }
    else console.error('[instagram-token] refresh failed', Math.round(left / 86_400_000), 'days left');
  }
  return { token, proof: undefined };
}
