'use strict';

if (typeof importScripts === 'function') importScripts('localization.js');

const API_BASE = 'https://ytubviral.com';
const FETCH_TIMEOUT_MS = 15000;
const REVIEW_PROMPT_ENABLED = true;
const REVIEW_MIN_DISTINCT_DAYS = 5;
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&Object.hasOwn(changes,'ytv_token')) { identityRevision++; retireExtensionIdentity(); }
  if(area==='local'&&Object.hasOwn(changes,'ytv_lang')) { keywordsOriginal?.retire(); generationOriginal?.retire(); seoLiveOriginal?.retire(); dailyIdeasOriginal?.retire(); channelStatsOriginal?.retire(); coachOriginal?.retire(); coachConversation=null; }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg, _sender)
    .then(sendResponse)
    .catch(err => sendResponse({ error: err.message || 'Unknown error', limit: err.limit }));
  return true; // keep channel open for async response
});

// Bound the entire local wait and decoded response bytes, including ignored transport aborts.
// A local abort never proves server cancellation, rollback or zero usage.
async function apiFetch(url, opts = {}) {
  const {timeoutMs=FETCH_TIMEOUT_MS,maxResponseBytes=1024*1024,signal:callerSignal,observeOriginal,...fetchOpts}=opts;
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000||!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<1||maxResponseBytes>1024*1024)throw Error('response_invalid');
  const target=new URL(url);if(target.origin!==API_BASE||!target.pathname.startsWith('/api/'))throw Error('response_invalid');
  if(callerSignal?.aborted)throw Error('timeout');
  const controller=new AbortController();let stopped=false,reader=null,responseBody=null,rejectWait;
  const interrupted=new Promise((_,reject)=>{rejectWait=reject;});
  const stop=()=>{stopped=true;controller.abort();rejectWait(Error('timeout'));};
  callerSignal?.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,timeoutMs);
  const cancel=()=>{try{if(reader)void reader.cancel().catch(()=>{});else void responseBody?.cancel().catch(()=>{});}catch{}};
  try{
    const work=(async()=>{
      let res;
      try{res=await fetch(url,{...fetchOpts,redirect:'error',signal:controller.signal});}
      catch{throw Error(stopped?'timeout':'network_error');}
      if(stopped){try{void res.body?.cancel().catch(()=>{});}catch{}throw Error('timeout');}
      responseBody=res.body;
      const length=res.headers.get('content-length');
      if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxResponseBytes))throw Error('response_invalid');
      const mime=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
      if(!/^application\/(?:[a-z0-9.+-]*\+)?json$/.test(mime)||!res.body){
        try{void res.body?.cancel().catch(()=>{});}catch{}
        return {res,data:{}};
      }
      reader=res.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
      for(;;){
        const part=await reader.read();if(stopped)throw Error('timeout');if(part.done)break;
        bytes+=part.value.byteLength;if(bytes>maxResponseBytes)throw Error('response_invalid');
        try{text+=decoder.decode(part.value,{stream:true});}catch{throw Error('response_invalid');}
      }
      let data={};
      try{data=JSON.parse(text+decoder.decode());}catch{/* Preserve the existing non-JSON error response behavior. */}
      return {res,data};
    })();
    observeOriginal?.(work);
    return await Promise.race([work,interrupted]);
  }finally{stopped=true;clearTimeout(timer);callerSignal?.removeEventListener('abort',stop);controller.abort();cancel();}
}

async function getToken() {
  return new Promise(resolve => {
    chrome.storage.local.get('ytv_token', data => resolve(data.ytv_token || null));
  });
}

const uiLocale = value => typeof extensionLocale === 'undefined'
  ? (['en', 'es', 'pt', 'hi', 'id', 'fr', 'de'].includes(value) ? value : undefined)
  : extensionLocale.normalize(value);
const browserLocale = () => typeof extensionLocale === 'undefined'
  ? uiLocale(chrome.i18n?.getUILanguage?.()?.split(/[-_]/)[0]) || 'en'
  : extensionLocale.browser();

async function getUiLocale() {
  return new Promise(resolve => {
    chrome.storage.local.get('ytv_lang', preference => {
      const chosen = uiLocale(preference.ytv_lang);
      if (chosen) { resolve(chosen); return; }
      chrome.storage.local.get('ytv_user', data => resolve(uiLocale(data.ytv_user?.lang) ?? browserLocale()));
    });
  });
}

async function getLang() {
  return await getUiLocale() === 'es' ? 'es' : 'en';
}

// Translates the two connection-level errors apiFetch can throw into the same bilingual
// copy every handler already used for its own domain errors, so renderError() in
// content.js doesn't need to know about them specially.
function connErrorMessage(err, lang, fallback) {
  if(err.message==='response_invalid')return lang==='en'?'Server response could not be confirmed.':'No se pudo confirmar la respuesta del servidor.';
  if (err.message === 'timeout') return lang === 'en' ? 'Request timed out. Try again.' : 'La petición tardó demasiado. Inténtalo de nuevo.';
  if (err.message === 'network_error') return lang === 'en' ? 'Connection error. Check your internet.' : 'Error de conexión. Comprueba tu internet.';
  return fallback;
}

// A marker is negative evidence only. Only this live service-worker producer may
// submit credentials, store its result, and close its own acknowledged attempt.
const PASSWORD_LOGIN_PENDING = 'ytv_password_login_pending';
let passwordLoginOriginal = null;
let tokenMutationOriginal = null;
async function passwordLogin(msg) {
  if (passwordLoginOriginal || tokenMutationOriginal) throw Error('Hay un acceso pendiente de confirmar.');
  retireExtensionIdentity();
  const original = {};
  passwordLoginOriginal = original;
  const deadline = performance.now() + 60_000;
  let retired = false, rejectWait, markerAttempted = false, closed = false;
  const stopped = new Promise((_, reject) => { rejectWait = reject; });
  const retire = () => { if (!retired) { retired = true; rejectWait(Error('No se pudo confirmar el acceso. No se repetirá automáticamente.')); } };
  const timer = setTimeout(retire, 60_000);
  const check = () => { if (performance.now() >= deadline) retire(); if (retired || passwordLoginOriginal !== original) throw Error('No se pudo confirmar el acceso. No se repetirá automáticamente.'); };
  const readPending = () => chrome.storage.local.get(PASSWORD_LOGIN_PENDING);
  const close = async key => {
    const row = await readPending();
    if (passwordLoginOriginal !== original || row[PASSWORD_LOGIN_PENDING]?.key !== key) throw Error('Hay un acceso pendiente de confirmar.');
    await chrome.storage.local.remove(PASSWORD_LOGIN_PENDING);
    closed = true;
  };
  const producer = (async () => {
    const lang = await getLang(); check();
    if (Object.hasOwn(await chrome.storage.local.get(IDENTITY_WRITE_PENDING), IDENTITY_WRITE_PENDING)) throw Error('No se pudo confirmar la cuenta.');
    check();
    const uncertain = lang === 'en' ? 'Sign-in could not be confirmed. It will not be repeated automatically.' : 'No se pudo confirmar el acceso. No se repetirá automáticamente.';
    const pending = await readPending(); check();
    if (Object.hasOwn(pending, PASSWORD_LOGIN_PENDING)) throw Error(lang === 'en' ? 'A previous sign-in still needs confirmation.' : 'Hay un acceso anterior pendiente de confirmar.');
    if (typeof msg.email !== 'string' || typeof msg.password !== 'string' || !msg.password || msg.password.length > 1024) throw Error(lang === 'en' ? 'Email and password required' : 'Email y contraseña requeridos');
    const email = msg.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error(lang === 'en' ? 'Incorrect credentials' : 'Credenciales incorrectas');
    const key = crypto.randomUUID();
    markerAttempted = true;
    await chrome.storage.local.set({ [PASSWORD_LOGIN_PENDING]: { key } }); check();
    let res, data;
    try { ({ res, data } = await apiFetch(API_BASE + '/api/extension/login', {
      method: 'POST', timeoutMs: 55_000, maxResponseBytes: 16*1024, credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ email, password: msg.password, ...(typeof msg.totp === 'string' ? { totp: msg.totp.trim() } : {}) }),
    })); } catch { throw Error(uncertain); }
    check();
    const known = { invalid_operation_key: [400, 'Email y contraseña requeridos', 'Email and password required'],
      invalid_credentials: [401, 'Credenciales incorrectas', 'Incorrect credentials'],
      email_unverified: [403, 'Verifica tu email antes de usar la extensión', 'Verify your email before using the extension'],
      login_rate_limited: [429, 'Demasiados intentos. Espera unos minutos.', 'Too many attempts. Wait a few minutes.'] };
    const rejection = known[data?.code];
    if (rejection && res.status === rejection[0]) {
      await close(key); check(); throw Error(rejection[lang === 'en' ? 2 : 1]);
    }
    if (res.status !== 200 || data?.key !== key || typeof data.userId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.userId)
      || data.email !== email || typeof data.token !== 'string' || !/^[a-f0-9]{64}$/.test(data.token)
      || typeof data.isPro !== 'boolean' || !(data.name === null || typeof data.name === 'string')) throw Error(uncertain);
    check();
    const user = { name: data.name, email, isPro: data.isPro, ...(uiLocale(data.lang) ? { lang: uiLocale(data.lang) } : {}) };
    // The already-dispatched native storage producer keeps its own ACK even if
    // the popup wait retires; it never starts a second store or HTTP attempt.
    await chrome.storage.local.set({ ytv_token: data.token, ytv_user: user });
    await close(key); check(); return user;
  })();
  void producer.finally(() => { if (passwordLoginOriginal === original && (!markerAttempted || closed)) passwordLoginOriginal = null; }).catch(() => {});
  try { return await Promise.race([producer, stopped]); }
  finally { retired = true; clearTimeout(timer); }
}

async function mutateExtensionToken(msg) {
  if (passwordLoginOriginal || tokenMutationOriginal) return msg.type === 'STORE_TOKEN' ? { ok: false } : Promise.reject(Error('Hay un acceso pendiente de confirmar.'));
  retireExtensionIdentity();
  const original = {}; tokenMutationOriginal = original;
  try {
    if (Object.hasOwn(await chrome.storage.local.get(IDENTITY_WRITE_PENDING), IDENTITY_WRITE_PENDING)) return msg.type === 'STORE_TOKEN' ? { ok: false } : Promise.reject(Error('No se pudo confirmar la cuenta.'));
    if (msg.type === 'LOGOUT') {
      await chrome.storage.local.remove(['ytv_token', 'ytv_user']);
      return { ok: true };
    }
    // Automatic web connection cannot override a retained password attempt.
    if (Object.hasOwn(await chrome.storage.local.get(PASSWORD_LOGIN_PENDING), PASSWORD_LOGIN_PENDING) || !msg.token) return { ok: false };
    await chrome.storage.local.set({ ytv_token: msg.token, ...(msg.user ? { ytv_user: msg.user } : {}) });
    return { ok: true };
  } finally { if (tokenMutationOriginal === original) tokenMutationOriginal = null; }
}

// A stored cache is display data, never authority to accept an account. A read
// shares only its live original promise. Token changes retire even an ABA value.
const IDENTITY_WRITE_PENDING = 'ytv_identity_write_pending';
let identityReadOriginal = null;
let identityRevision = 0;
const identityReadReceipts = new WeakMap();
function retireExtensionIdentity() { identityReadOriginal?.retire(); channelStatsOriginal?.retire(); seoLiveOriginal?.retire(); dailyIdeasOriginal?.retire(); bestTimeOriginal?.retire(); bestTimeUseOriginal?.retire(); abCreateOriginal?.retire(); competitorOriginal?.retire(); keywordsOriginal?.retire(); generationOriginal?.retire(); coachOriginal?.retire(); coachConversation=null; }
async function getExtensionIdentity(popupQuota = false) {
  if (identityReadOriginal) {
    if (!popupQuota) return identityReadOriginal.wait;
    // A concurrent dashboard read may have omitted the opt-in counters.
    const shared = await identityReadOriginal.wait;
    if (!shared || shared.isPro || identityReadReceipts.get(shared)?.quota !== undefined) return shared;
    if (identityReadOriginal) return identityReadOriginal.wait;
  }
  if (passwordLoginOriginal || tokenMutationOriginal) throw Error('No se pudo confirmar la cuenta.');
  const original = { revision: identityRevision, retire: null, wait: null, http: null };
  identityReadOriginal = original;
  const deadline = performance.now() + 30_000;
  let retired = false, rejectWait, writer = null;
  const stopped = new Promise((_, reject) => { rejectWait = reject; });
  const retire = () => { if (!retired) { retired = true; rejectWait(Error('No se pudo confirmar la cuenta.')); } };
  original.retire = retire;
  const timer = setTimeout(retire, 30_000);
  const check = () => {
    if (performance.now() >= deadline || original.revision !== identityRevision
      || identityReadOriginal !== original || passwordLoginOriginal
      || (tokenMutationOriginal && tokenMutationOriginal !== writer)) retire();
    if (retired) throw Error('No se pudo confirmar la cuenta.');
  };
  const producer = (async () => {
    const prior = await chrome.storage.local.get(IDENTITY_WRITE_PENDING); check();
    if (Object.hasOwn(prior, IDENTITY_WRITE_PENDING)) throw Error('No se pudo confirmar la cuenta.');
    const token = await getToken(); check();
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const readRef = crypto.randomUUID();
    const { res, data } = await apiFetch(API_BASE + '/api/extension/me', {
      timeoutMs: 25_000, maxResponseBytes: 16*1024, credentials: 'omit', cache: 'no-store',
      observeOriginal: promise => { original.http = promise; },
      headers: { Authorization: 'Bearer ' + token, 'X-YTV-Read-Ref': readRef, ...(popupQuota ? { 'X-YTV-Popup-Quota': '1' } : {}) },
    });
    check();
    const denied = res.status === 401 && data?.code === 'extension_unauthorized' && data.readRef === readRef;
    if (!denied && (res.status !== 200 || data?.readRef !== readRef || typeof data.userId !== 'string'
      || !/^[A-Za-z0-9_-]{1,128}$/.test(data.userId) || typeof data.email !== 'string' || data.email.length > 254
      || data.email !== data.email.trim().toLowerCase() || !/^[^\s@,;<>"\x00-\x1f\x7f]+@[^\s@,;<>"\x00-\x1f\x7f]+\.[^\s@,;<>"\x00-\x1f\x7f]+$/.test(data.email)
      || typeof data.isPro !== 'boolean' || !(data.name === null || typeof data.name === 'string')
      || !Number.isSafeInteger(data.expiresAt) || data.expiresAt <= Date.now())) throw Error('No se pudo confirmar la cuenta.');
    // Native re-read and event revision can only deny this captured credential.
    // They cannot adopt an old cache, token value, receipt or replacement reader.
    const current = await getToken(); check();
    if (current !== token) throw Error('No se pudo confirmar la cuenta.');
    writer = {}; tokenMutationOriginal = writer;
    const key = crypto.randomUUID(); let closed = false;
    const close = async () => {
      const row = await chrome.storage.local.get(IDENTITY_WRITE_PENDING);
      if (tokenMutationOriginal !== writer || row[IDENTITY_WRITE_PENDING]?.key !== key) throw Error('No se pudo confirmar la cuenta.');
      await chrome.storage.local.remove(IDENTITY_WRITE_PENDING); closed = true;
    };
    try {
      await chrome.storage.local.set({ [IDENTITY_WRITE_PENDING]: { key } });
      check();
      if (denied) { await chrome.storage.local.remove(['ytv_token', 'ytv_user']); await close(); return null; }
      const user = Object.freeze({ id: data.userId, name: data.name, email: data.email, isPro: data.isPro,
        ...(uiLocale(data.lang) ? { lang: uiLocale(data.lang) } : {}) });
      await chrome.storage.local.set({ ytv_user: user });
      await close(); check();
      if (data.expiresAt <= Date.now()) throw Error('No se pudo confirmar la cuenta.');
      identityReadReceipts.set(user, { token, revision: original.revision, expiresAt: data.expiresAt,
        quota: data.quota, trialEligible: data.trialEligible === true });
      return user;
    } finally { if (closed && tokenMutationOriginal === writer) tokenMutationOriginal = null; }
  })();
  // A cache mutation already dispatched keeps its own storage ACK and exclusion
  // after timeout. No replacement writer runs until that original settles.
  void producer.finally(async () => { if (original.http) await Promise.allSettled([original.http]); if (identityReadOriginal === original) identityReadOriginal = null; }).catch(() => {});
  original.wait = Promise.race([producer, stopped]).finally(() => { retired = true; clearTimeout(timer); });
  return original.wait;
}

const SEO_QUICK_PENDING = 'ytv_seo_quick_pending';
let seoQuickOriginal = null;
async function runSeoQuick(msg) {
  if (seoQuickOriginal) throw Error('No se pudo confirmar el análisis SEO anterior.');
  const original = {}; seoQuickOriginal = original;
  const revision = identityRevision, deadline = performance.now() + 60_000;
  const input = Object.freeze({ videoId: msg.videoId, lang: msg.lang });
  let retired = false, rejectWait, attempted = false, closed = false;
  const stopped = new Promise((_, reject) => { rejectWait = reject; });
  const retire = () => { if (!retired) { retired = true; rejectWait(Error('No se pudo confirmar el análisis SEO.')); } };
  const timer = setTimeout(retire, 60_000);
  const check = () => { if (performance.now() >= deadline || revision !== identityRevision || passwordLoginOriginal || tokenMutationOriginal) retire(); if (retired || seoQuickOriginal !== original) throw Error('No se pudo confirmar el análisis SEO.'); };
  const close = async key => {
    const row = await chrome.storage.local.get(SEO_QUICK_PENDING);
    if (seoQuickOriginal !== original || row[SEO_QUICK_PENDING]?.key !== key) throw Error('No se pudo confirmar el análisis SEO.');
    await chrome.storage.local.remove(SEO_QUICK_PENDING); closed = true;
  };
  const producer = (async () => {
    const stored = await chrome.storage.local.get(SEO_QUICK_PENDING); check();
    if (Object.hasOwn(stored, SEO_QUICK_PENDING)) throw Error('Hay un análisis SEO pendiente de confirmar.');
    const token = await getToken(); check();
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw Error('not_logged_in');
    const lang = input.lang === undefined ? await getLang() : input.lang; check();
    if (typeof input.videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(input.videoId) || !['es','en'].includes(lang)) throw Error('Datos de vídeo incorrectos.');
    const key = crypto.randomUUID(); attempted = true;
    await chrome.storage.local.set({ [SEO_QUICK_PENDING]: { key } }); check();
    const { res, data } = await apiFetch(API_BASE + '/api/extension/seo-quick', {
      method: 'POST', timeoutMs: 55_000, maxResponseBytes: 64*1024, cache: 'no-store', credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'Idempotency-Key': key },
      body: JSON.stringify({ videoId: input.videoId, lang }),
    }); check();
    if (data?.operationKey !== key) throw Error('No se pudo confirmar el análisis SEO.');
    const known = { invalid_video_input: 400, not_logged_in: 401, seo_configuration_unavailable: 503, video_not_found: 404 };
    if (Object.hasOwn(known, data.code) && res.status === known[data.code]) {
      await close(key); check(); throw Error(data.code === 'not_logged_in' ? 'not_logged_in' : data.code === 'video_not_found' ? 'Vídeo no encontrado.' : 'No se pudo analizar este vídeo.');
    }
    if (res.status !== 200 || data.videoId !== input.videoId || typeof data.title !== 'string'
      || !Number.isSafeInteger(data.score) || data.score < 0 || data.score > 100 || !Array.isArray(data.checklist)
      || !data.checklist.length || data.checklist.length > 50 || data.checklist.some(x => !x || typeof x.key !== 'string' || typeof x.label !== 'string'
        || typeof x.detail !== 'string' || typeof x.passed !== 'boolean' || !Number.isSafeInteger(x.weight) || x.weight < 1 || x.weight > 100)) throw Error('No se pudo confirmar el análisis SEO.');
    const weight = data.checklist.reduce((n,x)=>n+x.weight,0), passed = data.checklist.filter(x=>x.passed).reduce((n,x)=>n+x.weight,0);
    if (Math.round(passed/weight*100) !== data.score) throw Error('No se pudo confirmar el análisis SEO.');
    const current = await getToken(); check(); if (current !== token) throw Error('No se pudo confirmar el análisis SEO.');
    await close(key); check(); return data;
  })();
  void producer.finally(() => { if (seoQuickOriginal === original && (!attempted || closed)) seoQuickOriginal = null; }).catch(() => {});
  try { return await Promise.race([producer, stopped]); } finally { retired = true; clearTimeout(timer); }
}

const COMMENTS_PENDING = 'ytv_comments_pending';
let commentsOriginal = null;
function validCommentsResult(data, key, videoId, startedAt) {
  if (!data || data.operationKey !== key || data.videoId !== videoId || typeof data.commentsDisabled !== 'boolean'
    || !Number.isSafeInteger(data.totalComments) || data.totalComments < 0 || data.totalComments > 100
    || !Number.isSafeInteger(data.expiresAt) || data.expiresAt <= Date.now() || data.expiresAt > Date.parse(data.observedAt) + 55_000
    || typeof data.observedAt !== 'string' || !Number.isFinite(Date.parse(data.observedAt)) || Date.parse(data.observedAt) < startedAt || Date.parse(data.observedAt) > Date.now()
    || !data.dataQuality || data.dataQuality.source !== 'youtube-comment-sample' || data.dataQuality.sampleLimit !== 100 || data.dataQuality.order !== 'relevance'
    || data.dataQuality.sentiment !== 'keyword-heuristic' || data.dataQuality.freshness !== 'unconfirmed') return false;
  const valid = (list, limit, questions) => Array.isArray(list) && list.length <= Math.min(limit, data.totalComments) && list.every((c, i) =>
    c && typeof c.author === 'string' && c.author.length <= 200 && typeof c.text === 'string' && c.text.length <= 10_000
    && Number.isSafeInteger(c.likes) && c.likes >= 0 && Number.isSafeInteger(c.replies) && c.replies >= 0
    && typeof c.publishedAt === 'string' && Number.isFinite(Date.parse(c.publishedAt)) && Date.parse(c.publishedAt) >= 0 && Date.parse(c.publishedAt) <= Date.parse(data.observedAt)
    && (!questions || c.text.includes('?')) && (i === 0 || list[i-1].likes >= c.likes));
  if (data.topByLikes?.length !== Math.min(5,data.totalComments) || !valid(data.topByLikes, 5, false) || !valid(data.questions, 10, true) || !data.sentiment) return false;
  const values = ['positive','negative','neutral'].map(k=>data.sentiment[k]);
  if (values.some(v=>typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1 || Math.abs(Math.round(v*100)-v*100)>1e-8)) return false;
  if (data.commentsDisabled) return data.totalComments === 0 && values[0] === 0 && values[1] === 0 && values[2] === 1;
  return data.totalComments === 0 ? values.every(v=>v===0) : Math.abs(values.reduce((n,v)=>n+v,0)-1) <= 0.015;
}
async function runComments(msg) {
  if (commentsOriginal) throw Error('No se pudo confirmar el análisis de comentarios anterior.');
  const original = {}; commentsOriginal = original;
  const revision = identityRevision, deadline = performance.now() + 60_000, startedAt = Date.now();
  const videoId = msg.videoId;
  let retired = false, rejectWait, attempted = false, closed = false;
  const stopped = new Promise((_,reject)=>{rejectWait=reject;});
  const retire = () => { if (!retired) { retired=true; rejectWait(Error('No se pudo confirmar el análisis de comentarios.')); } };
  const timer = setTimeout(retire,60_000);
  const check = () => { if (performance.now() >= deadline || identityRevision !== revision || passwordLoginOriginal || tokenMutationOriginal) retire(); if (retired || commentsOriginal !== original) throw Error('No se pudo confirmar el análisis de comentarios.'); };
  const close = async key => {
    const row = await chrome.storage.local.get(COMMENTS_PENDING);
    if (commentsOriginal !== original || row[COMMENTS_PENDING]?.key !== key) throw Error('No se pudo confirmar el análisis de comentarios.');
    await chrome.storage.local.remove(COMMENTS_PENDING); closed=true;
  };
  const producer = (async()=>{
    for (const marker of [COMMENTS_PENDING, IDENTITY_WRITE_PENDING, PASSWORD_LOGIN_PENDING]) {
      const row = await chrome.storage.local.get(marker); check();
      if (Object.hasOwn(row,marker)) throw Error('Hay una operación pendiente de confirmar.');
    }
    const token = await getToken(); check();
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw Error('not_logged_in');
    if (typeof videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw Error('Datos de vídeo incorrectos.');
    const key = crypto.randomUUID(); attempted=true;
    await chrome.storage.local.set({[COMMENTS_PENDING]:{key}}); check();
    const {res,data} = await apiFetch(API_BASE+'/api/extension/comments',{
      method:'POST',timeoutMs:55_000,maxResponseBytes:512*1024,cache:'no-store',credentials:'omit',observeOriginal:promise=>{original.http=promise;},
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'Idempotency-Key':key},body:JSON.stringify({videoId}),
    }); check();
    if (data?.operationKey !== key) throw Error('No se pudo confirmar el análisis de comentarios.');
    const known = {invalid_video_input:400,not_logged_in:401,comments_configuration_unavailable:503};
    if (Object.hasOwn(known,data.code) && res.status === known[data.code]) {
      await close(key); check(); throw Error(data.code==='not_logged_in'?'not_logged_in':'No se pudieron consultar los comentarios.');
    }
    if (res.status !== 200 || !validCommentsResult(data,key,videoId,startedAt)) throw Error('No se pudo confirmar el análisis de comentarios.');
    const current = await getToken(); check();
    if (current !== token || data.expiresAt <= Date.now()) throw Error('No se pudo confirmar el análisis de comentarios.');
    await close(key); check();
    if (data.expiresAt <= Date.now()) throw Error('No se pudo confirmar el análisis de comentarios.');
    return data;
  })();
  void producer.finally(async()=>{ await Promise.allSettled(original.http?[original.http]:[]); if (commentsOriginal===original && (!attempted || closed)) commentsOriginal=null; }).catch(()=>{});
  try { return await Promise.race([producer,stopped]); } finally { retired=true; clearTimeout(timer); }
}

const VIDEO_BATCH_PENDING = 'ytv_video_batch_pending';
let videoBatchOriginal = null;
function validExtensionQuota(quota) {
 return quota && Number.isInteger(quota.remainingDays) && quota.remainingDays >= 0 && quota.remainingDays <= 42
   && typeof quota.blocked === 'boolean' && (!quota.blocked || quota.remainingDays === 0)
   && typeof quota.trialEligible === 'boolean' && typeof quota.resetsAt === 'string'
   && /^\d{4}-\d{2}-01T00:00:00\.000Z$/.test(quota.resetsAt);
}
async function openValueCheckout(msg, sender) {
  const { moment, lang } = msg;
  const caller = dailyIdeasCaller(sender);
  if (!caller || !lang || uiLocale(lang) !== lang ||
      !(caller.popup ? ['popup', 'daily_ideas'] : ['seo_card', 'video_batch', 'daily_ideas', 'comparator']).includes(moment)) return null;
  try {
    return await openQuotaCheckout({ lang: lang === 'es' ? 'es' : 'en' }, sender, msg);
  } catch {
    const url = API_BASE + '/pricing?checkout=monthly&utm_source=extension&utm_campaign=value_moment&utm_content=' + moment + '&lang=' + lang + '#pricing-pro';
    await chrome.tabs.create({ url });
    return { opened: true, fallback: true };
  }
}

async function openQuotaCheckout(msg, sender, offer) {
 if (!dailyIdeasCaller(sender) || !['es','en'].includes(msg.lang)) throw Error('checkout_unconfirmed');
 const revision = identityRevision, identity = await getExtensionIdentity();
 const receipt = identity && identityReadReceipts.get(identity);
 if (!receipt || receipt.revision !== revision || revision !== identityRevision) throw Error('not_logged_in');
 if (offer) {
   const key = offer.moment === 'comparator' ? 'ytv_compare_offer:' + identity.id : offer.moment === 'popup' ? 'ytv_popup_offer:' + identity.id : valueOfferKey(identity.id);
   const state = (await chrome.storage.local.get(key))[key];
   if (identity.isPro !== false || !state?.shown || state.dismissed || state.ref !== offer.ref ||
       state.lang !== offer.lang || state.moment !== offer.moment || revision !== identityRevision) throw Error('checkout_unconfirmed');
 }
 const key = crypto.randomUUID(), plan = 'monthly';
 const {res,data} = await apiFetch(API_BASE+'/api/stripe/checkout', {
   method:'POST', timeoutMs:55_000, maxResponseBytes:8192, credentials:'omit', cache:'no-store',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+receipt.token,'Idempotency-Key':key},
   body: JSON.stringify({plan,lang:msg.lang,...(offer ? {campaign:'value_moment',moment:offer.moment} : {})}),
 });
 const token = await getToken();
 if (revision !== identityRevision || token !== receipt.token || res.status !== 200 || data?.mode !== 'stripe'
     || data.key !== key || data.userId !== identity.id || data.email !== identity.email || data.plan !== plan || data.lang !== msg.lang
     || typeof data.url !== 'string' || !data.url.startsWith('https://checkout.stripe.com/')) throw Error('checkout_unconfirmed');
 const url = new URL(data.url);
 if (url.href !== data.url || url.origin !== 'https://checkout.stripe.com' || url.username || url.password) throw Error('checkout_unconfirmed');
 await chrome.tabs.create({url:url.href});
 if (offer) await trackExtensionEvent(token, {
   event: 'checkout_started_from_extension', moment: offer.moment, lang: offer.lang, ref: key,
 }).catch(() => {});
 return {opened:true};
}

async function getFounderOffer(msg, sender) {
  if (!dailyIdeasCaller(sender) || uiLocale(msg.lang) !== msg.lang || !msg.lang) return { active: false };
  try {
    const { res, data } = await apiFetch(API_BASE + '/api/founder-offer?lang=' + msg.lang + '&creator_referrals=1&terms=1', {
      maxResponseBytes: 2048, credentials: 'omit', cache: 'no-store',
    });
    if (res.ok) {
      const active = data?.active === true && typeof data.monthlyLabel === 'string'
        && data.monthlyLabel.length > 0 && data.monthlyLabel.length <= 120;
      return { active, ...(typeof data.regularPrice === 'string' && data.regularPrice.length <= 40 ? { regularPrice: data.regularPrice } : {}), ...(active ? { monthlyLabel: data.monthlyLabel } : {}),
        creatorReferralsEnabled: data?.creatorReferralsEnabled === true };
    }
  } catch { /* Leave the regular upgrade available if the offer lookup fails. */ }
  return { active: false };
}

let popupProUntil = 0;
const VALUE_OFFER_COOLDOWN = 7 * 24 * 60 * 60_000;
// Mounted, but never on screen long enough to be read.
const VALUE_OFFER_UNSEEN_COOLDOWN = 24 * 60 * 60_000;
let valueOfferUpdates = Promise.resolve();

// Keep 2.16 impressions and closes in the shared account history.
const valueOfferKey = id => 'ytv_value_offer:seo_quick_wins:' + id;
// An existing popup or tab may close before acknowledging the impression.
const offerPaused = state => state?.dismissals >= 2
  || (state?.at !== undefined && Date.now() - state.at < (!state.shown ? 60_000
    : state.visible || state.dismissed ? VALUE_OFFER_COOLDOWN : VALUE_OFFER_UNSEEN_COOLDOWN));
// Offers shown before 2.20 asked for a card. Announce the no-card trial once, unless the user closed one.
const beforeNoCardTrial = state => state?.shown === true && !state.dismissals && state.noCard === undefined;

async function updateValueOffer(msg, sender) {
  const caller = dailyIdeasCaller(sender);
  const { moment, lang, event } = msg;
  const popup = moment === 'popup';
  if (!caller || (popup ? !caller.popup : (caller.popup && moment !== 'daily_ideas') || !['seo_card', 'video_batch', 'daily_ideas', 'comparator'].includes(moment)) || !lang || uiLocale(lang) !== lang) return null;
  const claim = msg.type === 'CLAIM_VALUE_OFFER';
  // Avoid a fresh identity request for every batch during cooldown. Recheck under the queue below.
  if (claim && !popup && moment !== 'comparator') {
    const { ytv_user } = await chrome.storage.local.get('ytv_user');
    if (ytv_user?.id) {
      const key = valueOfferKey(ytv_user.id);
      const state = (await chrome.storage.local.get(key))[key];
      if (offerPaused(state) && !beforeNoCardTrial(state)) return null;
    }
  }
  const identity = claim ? await getExtensionIdentity(popup) : null;
  const receipt = identity && identityReadReceipts.get(identity);
  if (claim && (!receipt || identity.isPro !== false)) return null;

  // Serialize the read and write across tabs. Telemetry runs after the local update.
  const result = valueOfferUpdates.then(async () => {
    const revision = identityRevision;
    const { ytv_token: token, ytv_user: user } = await chrome.storage.local.get(['ytv_token', 'ytv_user']);
    if (!/^[a-f0-9]{64}$/.test(token ?? '') || !user?.id || user.isPro !== false
      || (claim && (identity.id !== user.id || receipt.token !== token || receipt.revision !== revision
        || receipt.expiresAt <= Date.now()))) return null;
    const key = moment === 'comparator' ? 'ytv_compare_offer:' + user.id : popup ? 'ytv_popup_offer:' + user.id : valueOfferKey(user.id);
    const state = (await chrome.storage.local.get(key))[key];
    if (revision !== identityRevision || await getToken() !== token || revision !== identityRevision) return null;
    const now = Date.now();
    const dismissals = state?.dismissals ?? 0;
    if (claim) {
      const noCard = receipt.trialEligible === true;
      if (!popup && moment !== 'comparator' && offerPaused(state)) {
        if (!beforeNoCardTrial(state)) return null;
        if (!noCard) {
          await chrome.storage.local.set({ [key]: { ...state, noCard } });
          return null;
        }
      }
      const ref = crypto.randomUUID();
      await chrome.storage.local.set({ [key]: { ref, lang, moment, at: now, dismissals, noCard } });
      return revision === identityRevision ? { ref, ...(popup ? { quota: receipt.quota } : {}), trialEligible: noCard } : null;
    }

    if (!state?.ref || state.ref !== msg.ref || state.lang !== lang || state.moment !== moment || state.dismissed) return null;
    if (event === 'release' && !state.shown) {
      await chrome.storage.local.set({ [key]: { dismissals } });
      return null;
    }
    if (event === 'value_offer_shown' && !state.shown) {
      await chrome.storage.local.set({ [key]: { ...state, shown: true } });
    } else if (event === 'value_offer_visible' && state.shown && !state.visible) {
      await chrome.storage.local.set({ [key]: { ...state, visible: true } });
    } else if (event === 'value_offer_dismissed' && state.shown) {
      await chrome.storage.local.set({ [key]: { ...state, dismissals: dismissals + 1, dismissed: true } });
    } else if (event !== 'value_offer_clicked' || !state.shown) {
      return null;
    }
    return { token, ref: state.ref };
  });
  valueOfferUpdates = result.catch(() => null);
  const update = await result;
  if (claim || !update) return update;
  await trackExtensionEvent(update.token, { event, moment, lang, ref: update.ref }).catch(() => {});
  return null;
}

function trackExtensionEvent(token, body) {
  return apiFetch(API_BASE + '/api/track', {
    method: 'POST', credentials: 'omit', cache: 'no-store', timeoutMs: 3000, maxResponseBytes: 4096,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ ...body, source: 'extension' }),
  });
}

let reviewUpdates = Promise.resolve();
async function reserveReviewPrompt(identity) {
  const receipt = identityReadReceipts.get(identity);
  const key = 'ytv_review_usage:' + identity.id;
  // A single worker owns the writes. Reserve before responding so two views
  // that reach the threshold on the same day cannot each show the prompt.
  const result = reviewUpdates.then(async () => {
    const current = () => receipt && receipt.revision === identityRevision && receipt.expiresAt > Date.now();
    if (!current()) return false;
    const storage = await chrome.storage.local.get([key, 'ytv_review_done']);
    const record = storage[key];
    if (storage.ytv_review_done || record?.shown || await getToken() !== receipt.token || !current()) return false;
    const day = new Date().toISOString().slice(0, 10);
    const days = new Set(Array.isArray(record?.days) ? record.days : []);
    if (days.has(day)) return false;
    days.add(day);
    const shown = days.size >= REVIEW_MIN_DISTINCT_DAYS;
    await chrome.storage.local.set({ [key]: shown ? { shown } : { days: [...days] } });
    return shown && current();
  });
  reviewUpdates = result.catch(() => false);
  return reviewUpdates;
}

async function getUserForView(msg, sender) {
  const user = await getExtensionIdentity();
  if (REVIEW_PROMPT_ENABLED && msg.reviewPrompt === true && user && dailyIdeasCaller(sender)
      && await reserveReviewPrompt(user)) return { ...user, reviewPrompt: true };
  return user;
}
function validVideoBatchResult(data,key,ids,startedAt,token) {
 if(!data||(data.extensionQuota!==undefined&&(!token||!validExtensionQuota(data.extensionQuota)))||data.operationKey!==key||JSON.stringify(data.requestedVideoIds)!==JSON.stringify(ids)||data.mode!==(token?'authenticated':'public')
  ||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||typeof data.observedAt!=='string'||!Number.isFinite(Date.parse(data.observedAt))||Date.parse(data.observedAt)<startedAt||Date.parse(data.observedAt)>Date.now()||data.expiresAt>Date.parse(data.observedAt)+55_000
  ||!data.dataQuality||data.dataQuality.source!=='youtube-batch-response'||data.dataQuality.freshness!=='unconfirmed'||data.dataQuality.velocity!=='lifetime-average'||!['available','unconfirmed'].includes(data.dataQuality.subscriberEnrichment)
  ||!Array.isArray(data.videos)||!Array.isArray(data.missingVideoIds)||data.videos.length+data.missingVideoIds.length!==ids.length)return false;
 const seen=new Set(),count=n=>n===null||Number.isSafeInteger(n)&&n>=0;
 for(const v of data.videos){
  if(!v||!ids.includes(v.videoId)||seen.has(v.videoId)||typeof v.title!=='string'||v.title.length>200||typeof v.channelTitle!=='string'||v.channelTitle.length>200||typeof v.channelId!=='string'||!/^UC[A-Za-z0-9_-]{22}$/.test(v.channelId)||!count(v.views)||!count(v.likes)||!count(v.comments)||!count(v.subscribers)
   ||typeof v.publishedAt!=='string'||!Number.isFinite(Date.parse(v.publishedAt))||Date.parse(v.publishedAt)<0||Date.parse(v.publishedAt)>Date.parse(data.observedAt)||!['available','hidden','unconfirmed'].includes(v.subscriberState)||v.subscriberState==='available'&&v.subscribers===null||v.subscriberState!=='available'&&v.subscribers!==null)return false;
  const observation=v.observedAt===undefined?Date.parse(data.observedAt):Date.parse(v.observedAt);
  if(!Number.isFinite(observation)||observation>Date.parse(data.observedAt)||observation<Date.parse(v.publishedAt)
    ||v.observedAt!==undefined&&!data.extensionQuota?.blocked)return false;
  const age=Math.max(1,(observation-Date.parse(v.publishedAt))/3600000),vph=v.views===null?null:Math.round(v.views/age*10)/10,engagement=v.views===null||v.likes===null||v.comments===null?null:v.views>0?Math.round((v.likes+v.comments)/v.views*1000)/10:0;
  if(v.likes!==null&&v.comments!==null&&!Number.isSafeInteger(v.likes+v.comments)||v.ageDays!==Math.floor(age/24)||v.ageHours!==Math.round(age)||v.vph!==vph||v.engagement!==engagement||[v.vph,v.engagement].some(n=>n!==null&&(!Number.isFinite(n)||!Number.isSafeInteger(Math.round(n*10))||n<0)))return false;
  seen.add(v.videoId);
 }
 for(const id of data.missingVideoIds){if(!ids.includes(id)||seen.has(id))return false;seen.add(id);}
 return seen.size===ids.length && (data.dataQuality.subscriberEnrichment==='available'?data.videos.every(v=>v.subscriberState!=='unconfirmed'):true);
}
async function runVideoBatch(msg) {
  if (videoBatchOriginal) throw Error('No se pudo confirmar el análisis de vídeos anterior.');
  const original = {}; videoBatchOriginal = original;
  const revision = identityRevision, deadline = performance.now() + 60_000, startedAt = Date.now();
  const videoIds = Array.isArray(msg.videoIds) ? Object.freeze([...msg.videoIds]) : null;
  let retired = false, rejectWait, attempted = false, closed = false;
  const stopped = new Promise((_,reject)=>{rejectWait=reject;});
  const retire = () => { if (!retired) { retired=true; rejectWait(Error('No se pudo confirmar el análisis de vídeos.')); } };
  const timer = setTimeout(retire,60_000);
  const check = () => { if (performance.now() >= deadline || identityRevision !== revision || passwordLoginOriginal || tokenMutationOriginal) retire(); if (retired || videoBatchOriginal !== original) throw Error('No se pudo confirmar el análisis de vídeos.'); };
  const close = async key => {
    const row = await chrome.storage.local.get(VIDEO_BATCH_PENDING);
    if (videoBatchOriginal !== original || row[VIDEO_BATCH_PENDING]?.key !== key) throw Error('No se pudo confirmar el análisis de vídeos.');
    await chrome.storage.local.remove(VIDEO_BATCH_PENDING); closed=true;
  };
  const producer = (async()=>{
    for (const marker of [VIDEO_BATCH_PENDING, IDENTITY_WRITE_PENDING, PASSWORD_LOGIN_PENDING]) {
      const row = await chrome.storage.local.get(marker); check();
      if (Object.hasOwn(row,marker)) throw Error('Hay una operación pendiente de confirmar.');
    }
    const token = await getToken(); check();
    if (token!==null && (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))) throw Error('not_logged_in');
    if (!videoIds || videoIds.length<1 || videoIds.length>50 || videoIds.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(id)) || new Set(videoIds).size!==videoIds.length) throw Error('Datos de vídeo incorrectos.');
    const key = crypto.randomUUID(); attempted=true;
    await chrome.storage.local.set({[VIDEO_BATCH_PENDING]:{key}}); check();
    const {res,data} = await apiFetch(API_BASE+'/api/extension/video-batch',{
      method:'POST',timeoutMs:55_000,maxResponseBytes:512*1024,cache:'no-store',credentials:'omit',observeOriginal:promise=>{original.http=promise;},
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'Idempotency-Key':key,'X-YTV-Extension-Quota':'2'},body:JSON.stringify({videoIds}),
    }); check();
    if (data?.operationKey !== key) throw Error('No se pudo confirmar el análisis de vídeos.');
    const known = {invalid_video_input:400,not_logged_in:401,batch_configuration_unavailable:503,rate_limited:429};
    if (Object.hasOwn(known,data.code) && res.status === known[data.code]) {
      await close(key); check(); throw Error(data.code==='not_logged_in'?'not_logged_in':'No se pudieron consultar los vídeos.');
    }
    if (res.status !== 200 || !validVideoBatchResult(data,key,videoIds,startedAt,token)) throw Error('No se pudo confirmar el análisis de vídeos.');
    const current = await getToken(); check();
    if (current !== token || data.expiresAt <= Date.now()) throw Error('No se pudo confirmar el análisis de vídeos.');
    await close(key); check();
    if (data.expiresAt <= Date.now()) throw Error('No se pudo confirmar el análisis de vídeos.');
    return data;
  })();
  void producer.finally(async()=>{ await Promise.allSettled(original.http?[original.http]:[]); if (videoBatchOriginal===original && (!attempted || closed)) videoBatchOriginal=null; }).catch(()=>{});
  try { return await Promise.race([producer,stopped]); } finally { retired=true; clearTimeout(timer); }
}

const SCORECARD_PENDING = 'ytv_scorecard_pending';
let scorecardOriginal = null, scorecardQueue = Promise.resolve();
const scorecardLive = new Map();
async function readScorecardToken() {const row=await chrome.storage.local.get('ytv_token');return Object.hasOwn(row,'ytv_token')?row.ytv_token:null;}
function validScorecardResult(d,key,id,startedAt,token) {
 const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().replace('.000Z','Z')===s.replace('.000Z','Z');
 const count=n=>n===null||Number.isSafeInteger(n)&&n>=0,ratio=n=>n===null||typeof n==='number'&&Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*10))&&n===Math.round(n*10)/10;
 if(!d||d.operationKey!==key||d.videoId!==id||d.mode!==(token?'authenticated':'public')||typeof d.isPro!=='boolean'||!token&&d.isPro
  ||!date(d.observedAt)||Date.parse(d.observedAt)<startedAt||Date.parse(d.observedAt)>Date.now()||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()||d.expiresAt>Date.parse(d.observedAt)+55000
  ||!date(d.publishedAt)||Date.parse(d.publishedAt)<0||Date.parse(d.publishedAt)>Date.parse(d.observedAt)||typeof d.title!=='string'||d.title.length>200||typeof d.channelTitle!=='string'||d.channelTitle.length>200||typeof d.channelId!=='string'||!/^UC[A-Za-z0-9_-]{22}$/.test(d.channelId)
  ||!Array.isArray(d.tags)||d.tags.length>100||d.tags.some(x=>typeof x!=='string'||x.length>500)||![d.views,d.likes,d.comments,d.durationSec,d.channelAvgViews].every(count)||![d.vph,d.vphLifetime,d.engagement,d.likesRatio,d.outlierMultiplier].every(ratio)||typeof d.vphRecent!=='boolean')return false;
 const q=d.dataQuality;if(!q||q.source!=='youtube-scorecard-response'||q.freshness!=='unconfirmed'||!['available','unconfirmed'].includes(q.tags)||!['available','unconfirmed'].includes(q.outlier)||!['original-acknowledged','not-recorded','unconfirmed'].includes(q.snapshot))return false;
 const age=Math.max(1,(Date.parse(d.observedAt)-Date.parse(d.publishedAt))/3600000);
 if(d.ageDays!==Math.floor(age/24)||d.ageHours!==Math.round(age)||d.likes!==null&&d.comments!==null&&!Number.isSafeInteger(d.likes+d.comments))return false;
 const average=d.views===null?null:Math.round(d.views/age*10)/10,eng=d.views===null||d.likes===null||d.comments===null?null:d.views>0?Math.round((d.likes+d.comments)/d.views*1000)/10:0,likes=d.views===null||d.likes===null?null:d.views>0?Math.round(d.likes/d.views*1000)/10:0;
 if(d.vphLifetime!==average||d.engagement!==eng||d.likesRatio!==likes||q.outlier!==(d.channelAvgViews===null?'unconfirmed':'available')||d.outlierMultiplier!==(d.views===null||!d.channelAvgViews?null:Math.round(d.views/d.channelAvgViews*10)/10))return false;
 if(d.vphRecent){const i=d.velocityInterval;if(!i||!date(i.from)||!date(i.to)||i.to!==d.observedAt||Date.parse(i.from)<0||!count(i.fromViews)||i.fromViews===null||i.toViews!==d.views||d.views===null||i.fromViews>d.views||q.velocity!=='interval-average'||q.snapshot!=='original-acknowledged')return false;const hours=(Date.parse(i.to)-Date.parse(i.from))/3600000;if(hours<.5||hours>720||d.vph!==Math.round((i.toViews-i.fromViews)/hours*10)/10)return false;}
 else if(d.velocityInterval!==null||d.vph!==average||q.velocity!=='lifetime-average')return false;
 const weights=[['title_length',8],['title_number',5],['title_caps',4],['title_emoji',3],['title_power',4],['desc_length',10],['desc_links',5],['desc_timestamps',7],['desc_hashtags',4],['desc_cta',3],['tags_count',8],['tags_long',4],['thumbnail',8],['captions',6],['engagement',7],['duration',5]];
 if(!Array.isArray(d.checks)||d.checks.length!==16||d.checks.some((c,n)=>!c||c.key!==weights[n][0]||c.w!==weights[n][1]||typeof c.available!=='boolean'||(c.available?typeof c.ok!=='boolean':c.ok!==null)))return false;
 if(q.tags==='unconfirmed'&&d.tags.length)return false;
 for(const c of d.checks){const available=c.key.startsWith('tags_')?q.tags==='available':c.key==='duration'?d.durationSec!==null:c.key==='engagement'?eng!==null:['thumbnail','captions'].includes(c.key)?c.available:true;if(c.available!==available)return false;if(c.available&&c.key==='duration'&&c.ok!==(d.durationSec>=480&&d.durationSec<=1200))return false;if(c.available&&c.key==='engagement'&&c.ok!==(d.views>0&&(d.likes+d.comments)/d.views>.03))return false;}
 const score=d.checks.every(c=>c.available)?Math.round(d.checks.filter(c=>c.ok).reduce((n,c)=>n+c.w,0)/d.checks.reduce((n,c)=>n+c.w,0)*100):null;
 return d.score===score&&q.score===(score===null?'unconfirmed':'heuristic')&&(d.views!==null||q.snapshot==='not-recorded');
}
function projectScorecardResult(d) {
 const out={};for(const k of ['videoId','title','channelId','channelTitle','publishedAt','views','likes','comments','vph','vphLifetime','vphRecent','engagement','likesRatio','ageDays','ageHours','durationSec','score','channelAvgViews','outlierMultiplier','isPro','mode','operationKey','observedAt','expiresAt'])out[k]=d[k];
 out.tags=Object.freeze([...d.tags]);out.checks=Object.freeze(d.checks.map(({key,ok,w,available})=>Object.freeze({key,ok,w,available})));out.dataQuality=Object.freeze({...d.dataQuality});out.velocityInterval=d.velocityInterval?Object.freeze({...d.velocityInterval}):null;return Object.freeze(out);
}
function runScorecard(msg) {
 const videoId=msg.videoId;if(typeof videoId!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(videoId))return Promise.reject(Error('Datos de vídeo incorrectos.'));
 const existing=scorecardLive.get(videoId);if(existing&&existing.revision===identityRevision&&!existing.retired&&performance.now()<existing.deadline)return existing.wait;
 if(scorecardLive.size>=20)return Promise.reject(Error('No se pudo confirmar el análisis del vídeo.'));
 const original={videoId,revision:identityRevision,deadline:performance.now()+60000,startedAt:Date.now(),retired:false};let rejectWait,attempted=false,closed=false;
 const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 const retire=()=>{if(!original.retired){original.retired=true;rejectWait(Error('No se pudo confirmar el análisis del vídeo.'));}};
 const timer=setTimeout(retire,60000),check=()=>{if(original.retired||performance.now()>=original.deadline||identityRevision!==original.revision||passwordLoginOriginal||tokenMutationOriginal)retire();if(original.retired)throw Error('No se pudo confirmar el análisis del vídeo.');};
 const producer=scorecardQueue.catch(()=>{}).then(async()=>{
  check();if(scorecardOriginal)throw Error('Hay un análisis de vídeo pendiente de confirmar.');scorecardOriginal=original;
  const close=async key=>{check();const row=await chrome.storage.local.get(SCORECARD_PENDING);check();if(row[SCORECARD_PENDING]?.key!==key)throw Error('No se pudo confirmar el análisis del vídeo.');await chrome.storage.local.remove(SCORECARD_PENDING);closed=true;check();};
  for(const marker of [SCORECARD_PENDING,IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(marker);check();if(Object.hasOwn(row,marker))throw Error('Hay una operación pendiente de confirmar.');}
  const token=await readScorecardToken();check();if(token!==null&&(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)))throw Error('not_logged_in');
  const key=crypto.randomUUID();attempted=true;await chrome.storage.local.set({[SCORECARD_PENDING]:{key}});check();
  const {res,data}=await apiFetch(API_BASE+'/api/extension/video-scorecard',{method:'POST',timeoutMs:Math.min(55000,Math.max(1,Math.floor(original.deadline-performance.now()))),maxResponseBytes:256*1024,cache:'no-store',credentials:'omit',observeOriginal:p=>{original.http=p;},headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),'Idempotency-Key':key},body:JSON.stringify({videoId})});check();
  if(data?.operationKey!==key)throw Error('No se pudo confirmar el análisis del vídeo.');
  const known={invalid_video_input:400,not_logged_in:401,scorecard_configuration_unavailable:503,rate_limited:429,video_not_found:404};
  if(Object.hasOwn(known,data.code)&&res.status===known[data.code]){const current=await readScorecardToken();check();if(current!==token)throw Error('No se pudo confirmar el análisis del vídeo.');await close(key);throw Error(data.code==='not_logged_in'?'not_logged_in':data.code==='rate_limited'?'rate_limited':'No se pudo consultar este vídeo.');}
  if(res.status!==200||!validScorecardResult(data,key,videoId,original.startedAt,token))throw Error('No se pudo confirmar el análisis del vídeo.');
  const projected=projectScorecardResult(data),current=await readScorecardToken();check();if(current!==token||projected.expiresAt<=Date.now())throw Error('No se pudo confirmar el análisis del vídeo.');await close(key);const finalToken=await readScorecardToken();check();if(finalToken!==token||projected.expiresAt<=Date.now())throw Error('No se pudo confirmar el análisis del vídeo.');return projected;
 });
 scorecardQueue=producer.finally(async()=>{if(original.http)await Promise.allSettled([original.http]);if(scorecardOriginal===original&&(!attempted||closed))scorecardOriginal=null;});void scorecardQueue.catch(()=>{});
 original.wait=Promise.race([producer,stopped]).finally(()=>{original.retired=true;clearTimeout(timer);if(scorecardLive.get(videoId)===original)scorecardLive.delete(videoId);});scorecardLive.set(videoId,original);return original.wait;
}

let bestTimeOriginal = null;
const BEST_TIME_USE_PENDING='ytv_best_time_use_pending';
const bestTimeReadReceipts=new WeakMap(),bestTimeUseBindings=new Map();
let bestTimeUseOriginal=null;
function bestTimeCaller(sender){
 try{const url=new URL(sender?.url);if(!['https://www.youtube.com','https://studio.youtube.com'].includes(url.origin)||!Number.isSafeInteger(sender?.tab?.id)||sender.tab.id<0||!Number.isSafeInteger(sender.frameId)||sender.frameId<0||typeof sender.documentId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sender.documentId))return null;return sender.tab.id+':'+sender.frameId+':'+sender.documentId+':'+url.href;}catch{return null;}
}
function validBestTimeResult(d,ref,startedAt) {
 const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
 if(!d||d.readRef!==ref||!date(d.observedAt)||Date.parse(d.observedAt)<startedAt||Date.parse(d.observedAt)>Date.now()||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()||d.expiresAt>Date.parse(d.observedAt)+25000)return false;
 const q=d.dataQuality;if(!q||q.source!=='stored-best-time-analysis'||q.freshness!=='unconfirmed'||q.provenance!=='unconfirmed'||q.recommendation!=='unconfirmed')return false;
 if(d.data===null)return q.analysisState==='absent'&&q.analysisExpiresAt===null;
 const data=d.data;if(!data||!date(data.analyzedAt)||Date.parse(data.analyzedAt)<0||Date.parse(data.analyzedAt)>Date.parse(d.observedAt)||!Number.isSafeInteger(data.videoCount)||data.videoCount<3||data.videoCount>50||!Array.isArray(data.topSlots)||data.topSlots.length>3)return false;
 const exp=Date.parse(data.analyzedAt)+30*86400000;if(q.analysisExpiresAt!==exp||!['historical','expired'].includes(q.analysisState)||q.analysisState==='expired'&&exp>Date.now()||q.analysisState==='historical'&&exp<=Date.parse(d.observedAt))return false;
 const cells=new Set();let videos=0;
 for(const s of data.topSlots){if(!s||Object.keys(s).length!==4||!['day','hour','score','videoCount'].every(k=>Number.isSafeInteger(s[k]))||s.day<0||s.day>6||s.hour<0||s.hour>23||s.score<1||s.score>100||s.videoCount<1||s.videoCount>data.videoCount||cells.has(s.day+':'+s.hour))return false;cells.add(s.day+':'+s.hour);videos+=s.videoCount;}
 if(videos>data.videoCount)return false;
 const tip=data.aiTip;return tip===null||!!tip&&typeof tip==='object'&&!Array.isArray(tip)&&Object.keys(tip).length===2&&['es','en'].every(k=>typeof tip[k]==='string'&&tip[k].length<=4096);
}
function projectBestTimeResult(d) {
 const data=d.data===null?null:Object.freeze({topSlots:Object.freeze(d.data.topSlots.map(({day,hour,score,videoCount})=>Object.freeze({day,hour,score,videoCount}))),aiTip:d.data.aiTip===null?null:Object.freeze({es:d.data.aiTip.es,en:d.data.aiTip.en}),videoCount:d.data.videoCount,analyzedAt:d.data.analyzedAt});
 return Object.freeze({readRef:d.readRef,observedAt:d.observedAt,expiresAt:d.expiresAt,data,dataQuality:Object.freeze({source:'stored-best-time-analysis',freshness:'unconfirmed',provenance:'unconfirmed',recommendation:'unconfirmed',analysisState:data===null?'absent':d.dataQuality.analysisExpiresAt<=Date.now()?'expired':'historical',analysisExpiresAt:d.dataQuality.analysisExpiresAt})});
}
async function getBestTimeRead() {
 if(bestTimeOriginal){if(!bestTimeOriginal.retired&&bestTimeOriginal.revision===identityRevision)return bestTimeOriginal.wait;throw Error('No se pudo confirmar la lectura anterior.');}
 const original={revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+30000,retired:false,http:null,retire:null,wait:null};bestTimeOriginal=original;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 const retire=()=>{if(!original.retired){original.retired=true;rejectWait(Error('No se pudo confirmar el análisis guardado.'));}};original.retire=retire;
 const timer=setTimeout(retire,30000),check=()=>{if(performance.now()>=original.deadline||original.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||bestTimeOriginal!==original)retire();if(original.retired)throw Error('No se pudo confirmar el análisis guardado.');};
 const producer=(async()=>{
  for(const marker of [IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(marker);check();if(Object.hasOwn(row,marker))throw Error('No se pudo confirmar la cuenta.');}
  const row=await chrome.storage.local.get('ytv_token'),token=row.ytv_token;check();if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('not_logged_in');
  const ref=crypto.randomUUID(),{res,data}=await apiFetch(API_BASE+'/api/extension/best-time',{method:'GET',timeoutMs:Math.min(25000,Math.max(1,Math.floor(original.deadline-performance.now()))),maxResponseBytes:64*1024,credentials:'omit',cache:'no-store',observeOriginal:p=>{original.http=p;},headers:{Authorization:'Bearer '+token,'X-YTV-Read-Ref':ref}});check();
  if(data?.readRef!==ref)throw Error('No se pudo confirmar el análisis guardado.');
  if(res.status===401&&data.code==='not_logged_in')throw Error('not_logged_in');
  if(res.status!==200||!validBestTimeResult(data,ref,original.startedAt))throw Error('No se pudo confirmar el análisis guardado.');
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==token||data.expiresAt<=Date.now())throw Error('No se pudo confirmar el análisis guardado.');const result=projectBestTimeResult(data);bestTimeReadReceipts.set(result,{token,revision:original.revision,deadline:original.deadline});return result;
 })();
 // Read-only: no durable effect or journal to replay. The original HTTP promise
 // must actually settle before another explicitly requested read may start.
 void producer.finally(async()=>{if(original.http)await Promise.allSettled([original.http]);if(bestTimeOriginal===original)bestTimeOriginal=null;}).catch(()=>{});
 original.wait=Promise.race([producer,stopped]).finally(()=>{original.retired=true;clearTimeout(timer);});return original.wait;
}
async function getBestTime(msg={},sender){
 const scope=msg.trackUse===true?bestTimeCaller(sender):null;if(msg.trackUse===true&&!scope)throw Error('No se pudo confirmar la vista.');
 const result=await getBestTimeRead();
 if(scope){const receipt=bestTimeReadReceipts.get(result);if(!receipt||receipt.revision!==identityRevision||receipt.deadline<=performance.now()||result.expiresAt<=Date.now())throw Error('No se pudo confirmar la vista.');
  for(const[k,b]of bestTimeUseBindings)if(b.receipt.deadline<=performance.now()||b.result.expiresAt<=Date.now())bestTimeUseBindings.delete(k);
  if(!bestTimeUseBindings.has(scope)&&bestTimeUseBindings.size>=32)throw Error('No se pudo confirmar la vista.');
  if(bestTimeUseBindings.get(scope)?.result!==result)bestTimeUseBindings.set(scope,{scope,result,receipt,used:false});
 }return result;
}
function validBestTimeUseResult(d,key,startedAt){
 const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
 return !!d&&Object.keys(d).length===5&&d.key===key&&date(d.observedAt)&&Date.parse(d.observedAt)>=startedAt&&Date.parse(d.observedAt)<=Date.now()&&Number.isSafeInteger(d.expiresAt)&&d.expiresAt>Date.now()&&d.expiresAt<=Date.parse(d.observedAt)+25000
  &&(d.usage==='recorded'&&d.eventAt===d.observedAt||d.usage==='throttled'&&d.eventAt===null);
}
function bestTimeUseCheck(original){
 if(original.retired||bestTimeUseOriginal!==original||performance.now()>=original.deadline||original.binding.receipt.revision!==identityRevision||original.binding.result.expiresAt<=Date.now()||passwordLoginOriginal||tokenMutationOriginal||bestTimeUseBindings.get(original.binding.scope)!==original.binding){original.retire();throw Error('Actividad sin confirmar.');}
}
async function getBestTimeUse(msg,sender){
 const scope=bestTimeCaller(sender),binding=scope&&bestTimeUseBindings.get(scope);
 if(!binding||binding.result.readRef!==msg.readRef)throw Error('Actividad sin confirmar.');
 if(bestTimeUseOriginal){if(bestTimeUseOriginal.binding===binding&&!bestTimeUseOriginal.retired)return bestTimeUseOriginal.wait;throw Error('Actividad anterior sin confirmar.');}
 if(binding.used)throw Error('Actividad anterior sin confirmar.');binding.used=true;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 const original={binding,startedAt:Date.now(),deadline:Math.min(binding.receipt.deadline,performance.now()+25000,performance.now()+binding.result.expiresAt-Date.now()),retired:false,http:null,attempted:false,closed:false,ready:false,key:null,wait:null,timer:null};bestTimeUseOriginal=original;
 original.retire=()=>{if(!original.retired){original.retired=true;rejectWait(Error('Actividad sin confirmar.'));}};original.timer=setTimeout(original.retire,Math.max(1,original.deadline-performance.now()));const check=()=>bestTimeUseCheck(original);
 const producer=(async()=>{
  check();for(const marker of [BEST_TIME_USE_PENDING,IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(marker);check();if(Object.hasOwn(row,marker))throw Error('Actividad anterior sin confirmar.');}
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==binding.receipt.token)throw Error('Actividad sin confirmar.');
  original.key=crypto.randomUUID();original.attempted=true;await chrome.storage.local.set({[BEST_TIME_USE_PENDING]:{key:original.key,readRef:binding.result.readRef}});check();
  const journal=await chrome.storage.local.get(BEST_TIME_USE_PENDING);check();if(journal[BEST_TIME_USE_PENDING]?.key!==original.key||journal[BEST_TIME_USE_PENDING]?.readRef!==binding.result.readRef)throw Error('Actividad sin confirmar.');
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==binding.receipt.token)throw Error('Actividad sin confirmar.');
  const {res,data}=await apiFetch(API_BASE+'/api/extension/best-time/use',{method:'POST',timeoutMs:Math.max(1,Math.floor(original.deadline-performance.now())),maxResponseBytes:4096,credentials:'omit',cache:'no-store',observeOriginal:p=>{original.http=p;},headers:{Authorization:'Bearer '+binding.receipt.token,'Idempotency-Key':original.key}});check();
  if(res.status!==200||!validBestTimeUseResult(data,original.key,original.startedAt))throw Error('Actividad sin confirmar.');
  const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==binding.receipt.token||data.expiresAt<=Date.now())throw Error('Actividad sin confirmar.');
  original.data=Object.freeze({key:data.key,readRef:binding.result.readRef,observedAt:data.observedAt,expiresAt:data.expiresAt,usage:data.usage,eventAt:data.eventAt});original.ready=true;return original.data;
 })();
 void producer.catch(()=>{original.retire();clearTimeout(original.timer);}).finally(async()=>{if(original.http)await Promise.allSettled([original.http]);if(bestTimeUseOriginal===original&&!original.attempted)bestTimeUseOriginal=null;}).catch(()=>{});
 original.wait=Promise.race([producer,stopped]);return original.wait;
}
async function acknowledgeBestTimeUse(msg,sender){
 const original=bestTimeUseOriginal;if(!original||!original.ready||bestTimeCaller(sender)!==original.binding.scope||msg.key!==original.key||msg.readRef!==original.binding.result.readRef)throw Error('Actividad sin confirmar.');
 const check=()=>bestTimeUseCheck(original);check();if(original.acknowledging)return original.acknowledging;
 original.acknowledging=(async()=>{
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==original.binding.receipt.token||original.data.expiresAt<=Date.now())throw Error('Actividad sin confirmar.');
  const row=await chrome.storage.local.get(BEST_TIME_USE_PENDING);check();if(row[BEST_TIME_USE_PENDING]?.key!==original.key||row[BEST_TIME_USE_PENDING]?.readRef!==msg.readRef)throw Error('Actividad sin confirmar.');
  await chrome.storage.local.remove(BEST_TIME_USE_PENDING);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==original.binding.receipt.token||original.data.expiresAt<=Date.now())throw Error('Actividad sin confirmar.');
  original.closed=true;clearTimeout(original.timer);if(original.http)await Promise.allSettled([original.http]);check();bestTimeUseOriginal=null;return Object.freeze({key:original.key,readRef:msg.readRef,closed:true});
 })();void original.acknowledging.catch(()=>{original.retire();clearTimeout(original.timer);});return original.acknowledging;
}

const AB_CREATE_PENDING='ytv_ab_create_pending';
let abCreateOriginal=null;
const abUuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
function abCaller(sender,videoId){
 const scope=bestTimeCaller(sender);if(!scope)return null;
 const u=new URL(sender.url),id=u.origin==='https://studio.youtube.com'?u.pathname.match(/^\/video\/([A-Za-z0-9_-]{11})\/edit\/?$/)?.[1]:u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})\/?$/)?.[1];
 return id===videoId?scope:null;
}
function abInput(msg){
 const title=v=>typeof v==='string'&&v===v.trim()&&v.length>0&&[...v].length<=100&&!/[\x00-\x1f\x7f]/.test(v);
 if(typeof msg.videoId!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(msg.videoId)||!title(msg.variantA)||!title(msg.variantB)||msg.hoursPerVariant!==undefined&&(!Number.isInteger(msg.hoursPerVariant)||msg.hoursPerVariant<12||msg.hoursPerVariant>168))return null;
 return Object.freeze({videoId:msg.videoId,variantA:msg.variantA,variantB:msg.variantB,hoursPerVariant:msg.hoursPerVariant??48});
}
function abCreateCheck(own){
 if(abCreateOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('ab_creation_unconfirmed');}
}
function abTestProjection(d,key,input,identity,startedAt){
 const t=d?.test,date=t?.startedAt;
 if(!d||Object.keys(d).length!==2||d.operationKey!==key||!t||typeof t.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(t.id)||t.userId!==identity.id||t.videoId!==input.videoId||t.variantA!==input.variantA||t.variantB!==input.variantB||t.hoursPerVariant!==input.hoursPerVariant||t.status!=='variant_a'||typeof date!=='string'||!Number.isFinite(Date.parse(date))||new Date(date).toISOString()!==date||Date.parse(date)<startedAt||Date.parse(date)>Date.now())throw Error('ab_creation_unconfirmed');
 return Object.freeze({id:t.id,videoId:t.videoId,variantA:t.variantA,variantB:t.variantB,hoursPerVariant:t.hoursPerVariant,status:t.status,startedAt:date});
}
async function createAbFromView(msg,sender){
 const input=abInput(msg),scope=input&&abCaller(sender,input.videoId);if(!input||!scope||!abUuid(msg.viewRef))throw Error('invalid_input');
 const snapshot=JSON.stringify(input);
 if(abCreateOriginal){const own=abCreateOriginal;if(!own.retired&&own.scope===scope&&own.viewRef===msg.viewRef&&own.snapshot===snapshot&&own.revision===identityRevision)return own.wait;throw Error('ab_creation_unconfirmed');}
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 const own={input,scope,snapshot,viewRef:msg.viewRef,revision:identityRevision,startedAt:Date.now(),expiresAt:Date.now()+60000,deadline:performance.now()+60000,retired:false,http:null,attempted:false,ready:false,key:null,identity:null,closed:false};abCreateOriginal=own;
 own.retire=()=>{if(!own.retired){own.retired=true;rejectWait(Error('ab_creation_unconfirmed'));}};own.timer=setTimeout(own.retire,60000);const check=()=>abCreateCheck(own);
 const producer=(async()=>{
  for(const marker of [AB_CREATE_PENDING,IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(marker);check();if(Object.hasOwn(row,marker))throw Error('ab_creation_unconfirmed');}
  const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!identity||!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');
  own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('ab_creation_unconfirmed');
  own.key=crypto.randomUUID();own.attempted=true;await chrome.storage.local.set({[AB_CREATE_PENDING]:{key:own.key,viewRef:own.viewRef,videoId:input.videoId}});check();
  const journal=await chrome.storage.local.get(AB_CREATE_PENDING);check();if(journal[AB_CREATE_PENDING]?.key!==own.key||journal[AB_CREATE_PENDING]?.viewRef!==own.viewRef||journal[AB_CREATE_PENDING]?.videoId!==input.videoId)throw Error('ab_creation_unconfirmed');
  const {res,data}=await apiFetch(API_BASE+'/api/extension/ab-test',{method:'POST',credentials:'omit',cache:'no-store',timeoutMs:Math.min(55000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:16*1024,observeOriginal:p=>{own.http=p;},headers:{Authorization:'Bearer '+receipt.token,'Content-Type':'application/json','Idempotency-Key':own.key},body:JSON.stringify(input)});check();
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('ab_creation_unconfirmed');
  const known={pro_required:403,active_test_exists:400,max_active_tests:400,youtube_not_connected:400,video_not_found:404,invalid_input:400,invalid_operation_key:400,not_logged_in:401};
  let result;
  if(res.status===201)result={outcome:'created',test:abTestProjection(data,own.key,input,identity,own.startedAt)};
  else if(data&&known[data.error]===res.status&&(data.error!=='max_active_tests'||Number.isSafeInteger(data.limit)&&data.limit>=1&&data.limit<=10))result={outcome:'rejected',code:data.error,...(data.error==='max_active_tests'?{limit:data.limit}:{})};
  else throw Error('ab_creation_unconfirmed');
  own.data=Object.freeze({key:own.key,viewRef:own.viewRef,videoId:input.videoId,expiresAt:own.expiresAt,...result});own.ready=true;check();return own.data;
 })();
 void producer.catch(()=>{own.retire();clearTimeout(own.timer);}).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);if(abCreateOriginal===own&&!own.attempted){abCreateOriginal=null;clearTimeout(own.timer);}}).catch(()=>{});
 own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeAbCreate(msg,sender){
 const own=abCreateOriginal;if(!own||!own.ready||abCaller(sender,own.input.videoId)!==own.scope||msg.key!==own.key||msg.viewRef!==own.viewRef)throw Error('ab_creation_unconfirmed');
 const check=()=>abCreateCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('ab_creation_unconfirmed');
  const row=await chrome.storage.local.get(AB_CREATE_PENDING);check();if(row[AB_CREATE_PENDING]?.key!==own.key||row[AB_CREATE_PENDING]?.viewRef!==own.viewRef||row[AB_CREATE_PENDING]?.videoId!==own.input.videoId)throw Error('ab_creation_unconfirmed');
  await chrome.storage.local.remove(AB_CREATE_PENDING);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==own.identityReceipt.token)throw Error('ab_creation_unconfirmed');
  if(own.http)await Promise.allSettled([own.http]);check();own.closed=true;clearTimeout(own.timer);abCreateOriginal=null;return Object.freeze({key:own.key,viewRef:own.viewRef,closed:true});
 })();void own.acknowledging.catch(()=>{own.retire();clearTimeout(own.timer);});return own.acknowledging;
}

let channelStatsOriginal=null;
function channelStatsCheck(own){if(channelStatsOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('channel_stats_unconfirmed');}}
async function channelStatsIdentityMarkers(check){for(const key of[IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(key);check();if(Object.hasOwn(row,key))throw Error('channel_stats_unconfirmed');}}
function channelStatsProjection(data,own){
 const e=data?.channelStats,fail=()=>{throw Error('channel_stats_unconfirmed');};
 if(!data||!e||Object.keys(e).length!==6||e.readRef!==own.readRef||e.viewRef!==own.viewRef||e.language!==own.lang||e.surface!==own.surface||e.userId!==own.identity.id||e.expiresAt!==data.expiresAt||data.readRef!==own.readRef||typeof data.isPro!=='boolean'||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.identityReceipt.expiresAt||data.expiresAt>own.postStartedAt+30000||data.expiresAt>Date.now()+25000)fail();
 if(data.code==='youtube_not_connected'&&data.error==='youtube_not_connected'){if(Object.keys(data).length!==6)fail();return Object.freeze({outcome:'not-connected',isPro:data.isPro});}
 if(Object.keys(data).length!==9)fail();
    const c=data.channel,g=data.growth,m=data.monetization,q=data.dataQuality,points=data.sparkline;
    const count=n=>Number.isSafeInteger(n)&&n>=0,percent=n=>count(n)&&n<=100;
    const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v&&Date.parse(v)<=Date.now();
    if(!c||typeof c.name!=='string'||c.name.length>512||typeof c.thumb!=='string'||c.thumb.length>2048
      || !['subs','totalViews','videoCount'].every(k=>count(c[k])) || !g || !['subs7d','subs30d','views7d','views30d'].every(k=>Number.isSafeInteger(g[k]))
      || !m||!percent(m.subsPct)||!percent(m.watchPct)||!count(m.estWatchHours)||!(m.subsEtaDays===null||count(m.subsEtaDays))
      || !q||q.source!=='cached-channel-history'||q.freshness!=='unconfirmed'||!date(q.cachedAt)||!date(q.metricsAsOf)
      || typeof q.growth7dAvailable!=='boolean'||typeof q.growth30dAvailable!=='boolean'||q.watchHours!=='view-based-estimate'||q.eligibility!=='not-assessed'
      || !(q.rateIntervalDays===null||Number.isFinite(q.rateIntervalDays)&&q.rateIntervalDays>=27&&q.rateIntervalDays<=33)
      || !Array.isArray(points)||points.length>30||points.some(x=>!x||!count(x.subs)||!count(x.views)||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!date(x.date+'T00:00:00.000Z'))
      || typeof data.isPro!=='boolean'||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now())throw Error('channel_stats_unconfirmed');
    if(points.some((x,i)=>i>0&&x.date<points[i-1].date)||m.subsPct!==Math.min(100,Math.round(c.subs/1000*100))
      ||m.estWatchHours!==Math.round(c.totalViews*.067)||m.watchPct!==Math.min(100,Math.round(m.estWatchHours/4000*100))
      ||q.growth30dAvailable!==(q.rateIntervalDays!==null)||(!q.growth7dAvailable&&(g.subs7d!==0||g.views7d!==0))
      ||(!q.growth30dAvailable&&(g.subs30d!==0||g.views30d!==0)))throw Error('channel_stats_unconfirmed');
    const eta=c.subs<1000&&g.subs30d>0&&q.rateIntervalDays!==null?Math.ceil((1000-c.subs)*q.rateIntervalDays/g.subs30d):null;
    if(m.subsEtaDays!==eta)throw Error('channel_stats_unconfirmed');
    if(c.thumb){let url;try{url=new URL(c.thumb);}catch{throw Error('channel_stats_unconfirmed');}if(url.protocol!=='https:'||url.username||url.password||url.port||!['yt3.ggpht.com','yt3.googleusercontent.com','lh3.googleusercontent.com','i.ytimg.com'].includes(url.hostname))throw Error('channel_stats_unconfirmed');}

 return Object.freeze({outcome:'available',isPro:data.isPro,channel:Object.freeze({name:c.name,thumb:c.thumb,subs:c.subs,totalViews:c.totalViews,videoCount:c.videoCount}),growth:Object.freeze({subs7d:g.subs7d,subs30d:g.subs30d,views7d:g.views7d,views30d:g.views30d}),monetization:Object.freeze({subsPct:m.subsPct,watchPct:m.watchPct,subsEtaDays:m.subsEtaDays,estWatchHours:m.estWatchHours}),sparkline:Object.freeze(points.map(({subs,views,date})=>Object.freeze({subs,views,date}))),dataQuality:Object.freeze({source:q.source,freshness:q.freshness,cachedAt:q.cachedAt,metricsAsOf:q.metricsAsOf,growth7dAvailable:q.growth7dAvailable,growth30dAvailable:q.growth30dAvailable,rateIntervalDays:q.rateIntervalDays,watchHours:q.watchHours,eligibility:q.eligibility})});
}
function retireChannelStatsFromView(msg,sender){const own=channelStatsOriginal,caller=dailyIdeasCaller(sender);if(own&&caller&&caller.document===own.document&&msg.viewRef===own.viewRef)own.retire();return{retired:!!own?.retired};}
async function getChannelStats(msg,sender){
 const caller=dailyIdeasCaller(sender);if(!caller||!abUuid(msg.viewRef)||!['es','en'].includes(msg.lang)||!['channel','popup'].includes(msg.surface)||caller.popup!==(msg.surface==='popup'))throw Error('channel_stats_unconfirmed');
 const snapshot=JSON.stringify([msg.lang,msg.surface]);if(channelStatsOriginal){const own=channelStatsOriginal;if(!own.retired&&own.scope===caller.scope&&own.snapshot===snapshot&&own.viewRef===msg.viewRef){channelStatsCheck(own);return own.wait;}throw Error('channel_stats_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('channel_stats_unconfirmed');
 const own={scope:caller.scope,document:caller.document,lang:msg.lang,surface:msg.surface,viewRef:msg.viewRef,snapshot,readRef:crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+30000,expiresAt:Date.now()+30000,controller:new AbortController(),retired:false,ready:false,drained:false,http:null};channelStatsOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});const release=()=>{if(own.retired&&own.drained&&channelStatsOriginal===own){channelStatsOriginal=null;clearTimeout(own.timer);}};own.retire=()=>{if(!own.retired){own.retired=true;own.controller.abort();rejectWait(Error('channel_stats_unconfirmed'));}release();};own.timer=setTimeout(own.retire,30000);const check=()=>channelStatsCheck(own);
 const producer=(async()=>{
  await channelStatsIdentityMarkers(check);const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('channel_stats_unconfirmed');
  own.postStartedAt=Date.now();const{res,data}=await apiFetch(API_BASE+'/api/extension/channel-stats',{method:'POST',body:'{}',signal:own.controller.signal,timeoutMs:Math.min(25000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:64*1024,credentials:'omit',cache:'no-store',observeOriginal:p=>{own.http=p;},headers:{Authorization:'Bearer '+receipt.token,'X-YTV-Read-Ref':own.readRef,'X-YTV-View-Ref':own.viewRef,'X-YTV-Language':own.lang,'X-YTV-Surface':own.surface,'Content-Type':'application/json'}});check();if(data?.readRef===own.readRef&&res.status===401&&data.code==='not_logged_in')throw Error('not_logged_in');if(!(res.status===200&&!data?.code||res.status===400&&data?.code==='youtube_not_connected'))throw Error('channel_stats_unconfirmed');
  await channelStatsIdentityMarkers(check);const projected=channelStatsProjection(data,own);own.expiresAt=Math.min(own.expiresAt,data.expiresAt);const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('channel_stats_unconfirmed');own.data=Object.freeze({readRef:own.readRef,viewRef:own.viewRef,language:own.lang,surface:own.surface,expiresAt:own.expiresAt,...projected});own.ready=true;check();return own.data;
 })();
 // Read-only purpose: no persistent journal or dated cache is authority. Only
 // genuine producer+HTTP completion releases a retired original for a fresh read.
 void producer.catch(()=>own.retire()).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);own.drained=true;release();}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeChannelStats(msg,sender){
 const own=channelStatsOriginal,caller=dailyIdeasCaller(sender);if(!own||!own.ready||!caller||caller.scope!==own.scope||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef||msg.surface!==own.surface)throw Error('channel_stats_unconfirmed');const check=()=>channelStatsCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{await channelStatsIdentityMarkers(check);const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('channel_stats_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();const last=await chrome.storage.local.get('ytv_token');check();if(last.ytv_token!==own.identityReceipt.token)throw Error('channel_stats_unconfirmed');await channelStatsIdentityMarkers(check);clearTimeout(own.timer);channelStatsOriginal=null;return Object.freeze({readRef:own.readRef,viewRef:own.viewRef,surface:own.surface,closed:true});})().catch(e=>{own.retire();throw e;});return own.acknowledging;
}

let seoLiveOriginal = null;
function seoLiveInput(msg){
 const input={title:msg.title===undefined?'':msg.title,description:msg.description===undefined?'':msg.description,tags:msg.tags===undefined?[]:msg.tags};
 if(typeof input.title!=='string'||input.title.length>200||typeof input.description!=='string'||input.description.length>10000||!Array.isArray(input.tags)||input.tags.length>100||input.tags.some(t=>typeof t!=='string'||t.length>500))throw Error('Datos SEO incorrectos.');
 input.tags=Object.freeze([...input.tags]);Object.freeze(input);if(new TextEncoder().encode(JSON.stringify(input)).byteLength>65536)throw Error('Datos SEO incorrectos.');return input;
}
function seoLiveCheck(own){
 if(seoLiveOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('seo_live_unconfirmed');}
}
function retireSeoLiveFromView(msg,sender){const own=seoLiveOriginal;if(own&&bestTimeCaller(sender)&&JSON.stringify([sender.tab.id,sender.frameId,sender.documentId])===own.documentScope&&msg.viewRef===own.viewRef)own.retire();return{retired:!!own?.retired};}
function seoLiveProjection(data,own){
 const fail=()=>{throw Error('seo_live_unconfirmed');},binding=data?.seoLive;
 if(!data||Object.keys(data).length!==6||data.readRef!==own.readRef||!binding||Object.keys(binding).length!==6||binding.readRef!==own.readRef||binding.viewRef!==own.viewRef||binding.language!==own.lang||binding.userId!==own.identity.id||JSON.stringify(binding.input)!==own.body||binding.expiresAt!==data.expiresAt||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.identityReceipt.expiresAt||data.expiresAt>own.postStartedAt+30000||data.expiresAt>Date.now()+25000)fail();
 const schema=[['title_length',8],['title_number',5],['title_caps',4],['title_emoji',3],['title_power',4],['desc_length',10],['desc_links',5],['desc_timestamps',7],['desc_hashtags',4],['desc_cta',3],['tags_count',8],['tags_long',4]];
 if(!Number.isSafeInteger(data.score)||data.score<0||data.score>100||data.titleLength!==own.input.title.length||!Array.isArray(data.checks)||data.checks.length!==schema.length||data.checks.some((x,i)=>!x||Object.keys(x).length!==3||x.key!==schema[i][0]||x.w!==schema[i][1]||typeof x.ok!=='boolean'))fail();
 const max=data.checks.reduce((n,x)=>n+x.w,0),raw=data.checks.filter(x=>x.ok).reduce((n,x)=>n+x.w,0);if(Math.round(raw/max*100)!==data.score)fail();
 return Object.freeze({score:data.score,titleLength:data.titleLength,checks:Object.freeze(data.checks.map(({key,w,ok})=>Object.freeze({key,w,ok})))});
}
async function seoLiveIdentityMarkers(check){for(const key of[IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(key);check();if(Object.hasOwn(row,key))throw Error('seo_live_unconfirmed');}}
async function runSeoLive(msg,sender){
 const scope=bestTimeCaller(sender),input=seoLiveInput(msg);if(!scope||new URL(sender.url).origin!=='https://studio.youtube.com'||!abUuid(msg.viewRef)||!['es','en'].includes(msg.lang))throw Error('seo_live_unconfirmed');
 const body=JSON.stringify(input),snapshot=JSON.stringify([body,msg.lang]);
 if(seoLiveOriginal){const own=seoLiveOriginal;if(!own.retired&&own.scope===scope&&own.viewRef===msg.viewRef&&own.snapshot===snapshot){seoLiveCheck(own);return own.wait;}throw Error('seo_live_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('seo_live_unconfirmed');
 const own={input,body,snapshot,scope,documentScope:JSON.stringify([sender.tab.id,sender.frameId,sender.documentId]),viewRef:msg.viewRef,lang:msg.lang,readRef:crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+30000,expiresAt:Date.now()+30000,controller:new AbortController(),retired:false,ready:false,drained:false,http:null};seoLiveOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 const release=()=>{if(own.retired&&own.drained&&seoLiveOriginal===own){seoLiveOriginal=null;clearTimeout(own.timer);}};
 own.retire=()=>{if(!own.retired){own.retired=true;own.controller.abort();rejectWait(Error('seo_live_unconfirmed'));}release();};own.timer=setTimeout(own.retire,30000);const check=()=>seoLiveCheck(own);
 const producer=(async()=>{
  await seoLiveIdentityMarkers(check);
  const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('seo_live_unconfirmed');
  own.postStartedAt=Date.now();const{res,data}=await apiFetch(API_BASE+'/api/extension/seo-live',{method:'POST',signal:own.controller.signal,timeoutMs:Math.min(25000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:128*1024,credentials:'omit',cache:'no-store',observeOriginal:p=>{own.http=p;},headers:{Authorization:'Bearer '+receipt.token,'X-YTV-Read-Ref':own.readRef,'X-YTV-View-Ref':own.viewRef,'X-YTV-Language':own.lang,'Content-Type':'application/json'},body});check();
  if(res.status!==200){if(data?.readRef===own.readRef&&res.status===401&&data.code==='not_logged_in')throw Error('not_logged_in');throw Error('seo_live_unconfirmed');}
  await seoLiveIdentityMarkers(check);const score=seoLiveProjection(data,own);own.expiresAt=Math.min(own.expiresAt,data.expiresAt);const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('seo_live_unconfirmed');
  own.data=Object.freeze({readRef:own.readRef,viewRef:own.viewRef,language:own.lang,expiresAt:own.expiresAt,...score});own.ready=true;check();return own.data;
 })();
 // This purpose only reads and scores. Retirement releases exclusion only after
 // the original producer AND HTTP actually settle; no journal or replay grant.
 void producer.catch(()=>own.retire()).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);own.drained=true;release();}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeSeoLive(msg,sender){
 const own=seoLiveOriginal;if(!own||!own.ready||bestTimeCaller(sender)!==own.scope||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef)throw Error('seo_live_unconfirmed');const check=()=>seoLiveCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{await seoLiveIdentityMarkers(check);const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('seo_live_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==own.identityReceipt.token)throw Error('seo_live_unconfirmed');await seoLiveIdentityMarkers(check);clearTimeout(own.timer);seoLiveOriginal=null;return Object.freeze({readRef:own.readRef,viewRef:own.viewRef,closed:true});})().catch(error=>{own.retire();throw error;});return own.acknowledging;
}

let dailyIdeasOriginal=null;
function dailyIdeasCaller(sender){
 const content=bestTimeCaller(sender);if(content)return{scope:'content:'+content,document:JSON.stringify([sender.tab.id,sender.frameId,sender.documentId]),popup:false};
 try{const id=chrome.runtime.id,url=chrome.runtime.getURL('popup.html');if(typeof id!=='string'||!/^[a-p]{32}$/.test(id)||sender?.id!==id||sender.url!==url||sender.tab!==undefined||sender.frameId!==undefined&&sender.frameId!==0||typeof sender.documentId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(sender.documentId))return null;return{scope:'popup:'+id+':'+sender.documentId+':'+url,document:JSON.stringify([id,sender.documentId]),popup:true};}catch{return null;}
}
function dailyIdeasCheck(own){if(dailyIdeasOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||new Date(Date.now()).toISOString().slice(0,10)!==own.day||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('daily_ideas_unconfirmed');}}
async function dailyIdeasIdentityMarkers(check){for(const key of[IDENTITY_WRITE_PENDING,PASSWORD_LOGIN_PENDING]){const row=await chrome.storage.local.get(key);check();if(Object.hasOwn(row,key))throw Error('daily_ideas_unconfirmed');}}
function dailyIdeasProjection(d,own){
 const fail=()=>{throw Error('daily_ideas_unconfirmed');},e=d?.dailyIdeas;
 if(!d||Object.keys(d).length!==(d.extensionQuota===undefined?9:10)||d.extensionQuota!==undefined&&!validExtensionQuota(d.extensionQuota)||!e||Object.keys(e).length!==6||e.readRef!==own.readRef||e.viewRef!==own.viewRef||e.language!==own.lang||e.requestedDate!==own.day||e.userId!==own.identity.id||e.expiresAt!==d.expiresAt||d.readRef!==own.readRef||d.requestedDate!==own.day||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()||d.expiresAt>own.identityReceipt.expiresAt||d.expiresAt>own.postStartedAt+30000||d.expiresAt>Date.now()+25000||d.expiresAt>own.dayEnd||typeof d.channelConnected!=='boolean')fail();
 const q=d.dataQuality;if(!q||Object.keys(q).length!==4||q.source!=='stored-daily-ideas'||!(q.freshness==='unconfirmed'||q.freshness==='saved'&&d.extensionQuota?.blocked)||q.connection!=='stored-channel-reference')fail();
 let ideas=null;if(d.ideas===null){if(d.date!==null||q.savedAt!==null||d.batchState!==(d.channelConnected?'pending':'not-connected'))fail();}
 else{const at=typeof q.savedAt==='string'?Date.parse(q.savedAt):NaN;if(!d.channelConnected||d.batchState!=='available'||(q.freshness==='saved'?typeof d.date!=='string'||d.date>=own.day:d.date!==own.day)||!Number.isFinite(at)||at<0||at>Date.now()||new Date(at).toISOString()!==q.savedAt||q.savedAt.slice(0,10)!==d.date||!Array.isArray(d.ideas)||d.ideas.length<1||d.ideas.length>5||new TextEncoder().encode(JSON.stringify(d.ideas)).byteLength>48*1024)fail();ideas=Object.freeze(d.ideas.map(x=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==4||!['title_es','title_en','idea_es','idea_en'].every(k=>typeof x[k]==='string'&&x[k].trim()&&x[k].length<=(k.startsWith('title')?200:4000)))fail();return Object.freeze({title_es:x.title_es,title_en:x.title_en,idea_es:x.idea_es,idea_en:x.idea_en});}));}
 return Object.freeze({requestedDate:own.day,date:d.date,channelConnected:d.channelConnected,batchState:d.batchState,ideas,...(d.extensionQuota?{extensionQuota:Object.freeze({...d.extensionQuota})}:{}),dataQuality:Object.freeze({...q})});
}
function retireDailyIdeasFromView(msg,sender){const own=dailyIdeasOriginal,caller=dailyIdeasCaller(sender);if(own&&caller&&caller.document===own.document&&msg.viewRef===own.viewRef)own.retire();return{retired:!!own?.retired};}
async function readDailyIdeas(msg,sender){
 const caller=dailyIdeasCaller(sender),day=new Date(Date.now()).toISOString().slice(0,10);if(!caller||!abUuid(msg.viewRef)||!['es','en'].includes(msg.lang)||msg.day!==day||!['ideas','channel','popup'].includes(msg.surface)||caller.popup!==(msg.surface==='popup'))throw Error('daily_ideas_unconfirmed');
 const snapshot=JSON.stringify([msg.lang,day,msg.surface]);if(dailyIdeasOriginal){const own=dailyIdeasOriginal;if(!own.retired&&own.scope===caller.scope&&own.snapshot===snapshot&&own.viewRef===msg.viewRef){dailyIdeasCheck(own);return own.wait;}throw Error('daily_ideas_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('daily_ideas_unconfirmed');
 const dayEnd=Date.parse(day+'T00:00:00Z')+86400000,own={scope:caller.scope,document:caller.document,day,dayEnd,lang:msg.lang,surface:msg.surface,viewRef:msg.viewRef,snapshot,readRef:crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+30000,expiresAt:Math.min(Date.now()+30000,dayEnd),controller:new AbortController(),retired:false,ready:false,drained:false,http:null};dailyIdeasOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});const release=()=>{if(own.retired&&own.drained&&dailyIdeasOriginal===own){dailyIdeasOriginal=null;clearTimeout(own.timer);}};own.retire=()=>{if(!own.retired){own.retired=true;own.controller.abort();rejectWait(Error('daily_ideas_unconfirmed'));}release();};own.timer=setTimeout(own.retire,Math.max(1,Math.min(30000,dayEnd-Date.now())));const check=()=>dailyIdeasCheck(own);
 const producer=(async()=>{
  await dailyIdeasIdentityMarkers(check);const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('daily_ideas_unconfirmed');
  own.postStartedAt=Date.now();const{res,data}=await apiFetch(API_BASE+'/api/extension/daily-ideas',{method:'GET',signal:own.controller.signal,timeoutMs:Math.min(25000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:64*1024,credentials:'omit',cache:'no-store',observeOriginal:p=>{own.http=p;},headers:{Authorization:'Bearer '+receipt.token,'X-YTV-Read-Ref':own.readRef,'X-YTV-View-Ref':own.viewRef,'X-YTV-Language':own.lang,'X-YTV-Requested-Date':own.day,'X-YTV-Extension-Quota':'2'}});check();if(res.status!==200){if(data?.readRef===own.readRef&&res.status===401&&data.code==='not_logged_in')throw Error('not_logged_in');throw Error('daily_ideas_unconfirmed');}
  await dailyIdeasIdentityMarkers(check);const projected=dailyIdeasProjection(data,own);own.expiresAt=Math.min(own.expiresAt,data.expiresAt);const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('daily_ideas_unconfirmed');own.data=Object.freeze({readRef:own.readRef,viewRef:own.viewRef,language:own.lang,surface:own.surface,expiresAt:own.expiresAt,...projected});own.ready=true;check();return own.data;
 })();
 // Read-only purpose: no persistent journal or dated cache is authority. Only
 // genuine producer+HTTP completion releases a retired original for a fresh read.
 void producer.catch(()=>own.retire()).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);own.drained=true;release();}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeDailyIdeas(msg,sender){
 const own=dailyIdeasOriginal,caller=dailyIdeasCaller(sender);if(!own||!own.ready||!caller||caller.scope!==own.scope||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef||msg.surface!==own.surface)throw Error('daily_ideas_unconfirmed');const check=()=>dailyIdeasCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{await dailyIdeasIdentityMarkers(check);const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('daily_ideas_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();const last=await chrome.storage.local.get('ytv_token');check();if(last.ytv_token!==own.identityReceipt.token)throw Error('daily_ideas_unconfirmed');await dailyIdeasIdentityMarkers(check);clearTimeout(own.timer);dailyIdeasOriginal=null;return Object.freeze({readRef:own.readRef,viewRef:own.viewRef,surface:own.surface,closed:true});})().catch(e=>{own.retire();throw e;});return own.acknowledging;
}

const COMPETITOR_PENDING='ytv_competitor_pending';let competitorOriginal=null;
function competitorSelection(input){
 if(typeof input!=='string'||!input||input!==input.trim()||input.length>2048||/[\x00-\x1f\x7f]/.test(input))return null;
 if(/^UC[\w-]{22}$/.test(input))return{kind:'id',value:input};
 let path=input;try{if(!input.startsWith('@')){const u=new URL(input);if(u.protocol!=='https:'||!['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;path=decodeURIComponent(u.pathname).replace(/\/$/,'');}}catch{return null;}
 if(/[\x00-\x1f\x7f]/.test(path))return null;
 const id=path.match(/^\/channel\/(UC[\w-]{22})$/);if(id)return{kind:'id',value:id[1]};
 const handle=path.match(/^\/?@([^/?#\s]{1,100})$/);if(handle)return{kind:'handle',value:handle[1]};
 const name=path.match(/^\/(?:c|user)\/([^/?#\s]{1,100})$/);return name?{kind:'name',value:name[1]}:null;
}
function competitorProjection(d,own){
 const fail=()=>{throw Error('competitor_unconfirmed');},count=n=>Number.isSafeInteger(n)&&n>=0,text=(v,n)=>typeof v==='string'&&v.length<=n;
 const date=v=>{if(!text(v,64)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v))||Date.parse(v)<0||Date.parse(v)>Date.parse(d.observedAt))return false;const [y,m,day]=v.slice(0,10).split('-').map(Number),at=new Date(Date.UTC(y,m-1,day));return at.getUTCFullYear()===y&&at.getUTCMonth()===m-1&&at.getUTCDate()===day;};
 const thumb=v=>{if(v==='')return true;if(!text(v,2048))return false;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port;}catch{return false;}};
 if(!d||Object.keys(d).length!==15||d.readRef!==own.readRef||d.userId!==own.identity.id||d.language!==own.lang||d.input!==own.input||!text(d.observedAt,64)||!Number.isFinite(Date.parse(d.observedAt))||new Date(d.observedAt).toISOString()!==d.observedAt||Date.parse(d.observedAt)<own.startedAt||Date.parse(d.observedAt)>Date.now()||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()||d.expiresAt>Date.parse(d.observedAt)+25000||d.expiresAt>own.identityReceipt.expiresAt)fail();
 const c=d.channel;if(!c||!/^UC[\w-]{22}$/.test(c.id)||own.selected.kind==='id'&&c.id!==own.selected.value||!text(c.name,1000)||!text(c.description,200)||!thumb(c.thumbnail)||!(c.country===null||typeof c.country==='string'&&/^[A-Z]{2}$/.test(c.country))||!['subscribers','totalViews','videoCount'].every(k=>count(c[k])))fail();
 if(!Array.isArray(d.topVideos)||d.topVideos.length>10||!Array.isArray(d.keywords)||d.keywords.length>12||d.keywords.some(x=>!text(x,2048))||!text(d.uploadFrequency,128)||!count(d.avgViews)||!count(d.totalVideosRequested)||d.totalVideosRequested>50||!count(d.totalVideosAvailable)||d.totalVideosAvailable>d.totalVideosRequested||d.topVideos.length> d.totalVideosAvailable||d.topVideos.length!==Math.min(10,d.totalVideosAvailable)||!Array.isArray(d.unavailableVideoIds)||d.unavailableVideoIds.length!==d.totalVideosRequested-d.totalVideosAvailable||!['complete','partial'].includes(d.collectionStatus)||d.collectionStatus!==(d.unavailableVideoIds.length?'partial':'complete'))fail();
 const ids=new Set();for(const v of d.topVideos){if(!v||!text(v.videoId,128)||!/^[\w-]{1,128}$/.test(v.videoId)||ids.has(v.videoId)||!text(v.title,1000)||!thumb(v.thumbnail)||!date(v.publishedAt)||!count(v.views)||!count(v.likes))fail();ids.add(v.videoId);}
 for(const id of d.unavailableVideoIds){if(typeof id!=='string'||!/^[\w-]{1,128}$/.test(id)||ids.has(id))fail();ids.add(id);}
 if(d.topVideos.some((v,i)=>i>0&&v.views>d.topVideos[i-1].views))fail();
 const total=d.topVideos.reduce((n,v)=>n+BigInt(v.views),0n),avg=d.topVideos.length?Number((total+BigInt(Math.floor(d.topVideos.length/2)))/BigInt(d.topVideos.length)):0;if(d.avgViews!==avg)fail();
 return Object.freeze({language:d.language,input:d.input,channel:Object.freeze({id:c.id,name:c.name,description:c.description,thumbnail:c.thumbnail,country:c.country,subscribers:c.subscribers,totalViews:c.totalViews,videoCount:c.videoCount}),topVideos:Object.freeze(d.topVideos.map(v=>Object.freeze({videoId:v.videoId,title:v.title,thumbnail:v.thumbnail,publishedAt:v.publishedAt,views:v.views,likes:v.likes}))),keywords:Object.freeze([...d.keywords]),uploadFrequency:d.uploadFrequency,avgViews:d.avgViews,collectionStatus:d.collectionStatus,unavailableVideoIds:Object.freeze([...d.unavailableVideoIds]),totalVideosRequested:d.totalVideosRequested,totalVideosAvailable:d.totalVideosAvailable,observedAt:d.observedAt});
}
function competitorCheck(own){
 if(competitorOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('competitor_unconfirmed');}
}
async function readCompetitorFromView(msg,sender){
 const scope=bestTimeCaller(sender),selected=competitorSelection(msg.url);if(!scope||!selected||!['en','es'].includes(msg.lang)||!abUuid(msg.viewRef))throw Error('competitor_unconfirmed');
 const snapshot=JSON.stringify([msg.url,msg.lang]);
 if(competitorOriginal){const own=competitorOriginal;if(!own.retired&&own.scope===scope&&own.viewRef===msg.viewRef&&own.snapshot===snapshot&&own.revision===identityRevision){competitorCheck(own);return own.wait;}throw Error('competitor_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('competitor_unconfirmed');
 const own={scope,selected,input:msg.url,lang:msg.lang,viewRef:msg.viewRef,snapshot,readRef:crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+60000,expiresAt:Date.now()+60000,retired:false,attempted:false,ready:false,http:null,identity:null};competitorOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});own.retire=()=>{if(!own.retired){own.retired=true;rejectWait(Error('competitor_unconfirmed'));}};own.timer=setTimeout(own.retire,60000);const check=()=>competitorCheck(own);
 const producer=(async()=>{
  const prior=await chrome.storage.local.get(COMPETITOR_PENDING);check();if(Object.hasOwn(prior,COMPETITOR_PENDING))throw Error('competitor_unconfirmed');
  const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!identity||!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('competitor_unconfirmed');
  own.attempted=true;await chrome.storage.local.set({[COMPETITOR_PENDING]:{readRef:own.readRef,viewRef:own.viewRef,input:own.input,lang:own.lang}});check();
  const row=await chrome.storage.local.get(COMPETITOR_PENDING);check();if(row[COMPETITOR_PENDING]?.readRef!==own.readRef||row[COMPETITOR_PENDING]?.viewRef!==own.viewRef||row[COMPETITOR_PENDING]?.input!==own.input||row[COMPETITOR_PENDING]?.lang!==own.lang)throw Error('competitor_unconfirmed');
  const {res,data}=await apiFetch(API_BASE+'/api/youtube/competitor',{method:'POST',credentials:'omit',cache:'no-store',timeoutMs:Math.min(25000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:256*1024,observeOriginal:p=>{own.http=p;},headers:{Authorization:'Bearer '+receipt.token,'X-YTV-Read-Ref':own.readRef,'Content-Type':'application/json'},body:JSON.stringify({url:own.input,lang:own.lang})});check();
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('competitor_unconfirmed');
  let result;if(res.status===200){result={outcome:'analysis',data:competitorProjection(data,own)};own.expiresAt=Math.min(own.expiresAt,data.expiresAt);}else{const known={pro_required:403,Unauthorized:401,invalid_selection:400,'Missing URL':400,channel_not_found:404};if(!data||known[data.error]!==res.status)throw Error('competitor_unconfirmed');result={outcome:'rejected',code:data.error==='Unauthorized'?'not_logged_in':data.error==='Missing URL'?'invalid_selection':data.error};}
  own.data=Object.freeze({readRef:own.readRef,viewRef:own.viewRef,input:own.input,language:own.lang,expiresAt:own.expiresAt,...result});own.ready=true;check();return own.data;
 })();
 void producer.catch(()=>{own.retire();clearTimeout(own.timer);}).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);if(competitorOriginal===own&&!own.attempted){competitorOriginal=null;clearTimeout(own.timer);}}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeCompetitor(msg,sender){
 const own=competitorOriginal;if(!own||!own.ready||bestTimeCaller(sender)!==own.scope||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef)throw Error('competitor_unconfirmed');const check=()=>competitorCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('competitor_unconfirmed');const row=await chrome.storage.local.get(COMPETITOR_PENDING);check();if(row[COMPETITOR_PENDING]?.readRef!==own.readRef||row[COMPETITOR_PENDING]?.viewRef!==own.viewRef||row[COMPETITOR_PENDING]?.input!==own.input||row[COMPETITOR_PENDING]?.lang!==own.lang)throw Error('competitor_unconfirmed');await chrome.storage.local.remove(COMPETITOR_PENDING);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==own.identityReceipt.token)throw Error('competitor_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();clearTimeout(own.timer);competitorOriginal=null;return Object.freeze({readRef:own.readRef,viewRef:own.viewRef,closed:true});})().catch(error=>{own.retire();clearTimeout(own.timer);throw error;});return own.acknowledging;
}


const KEYWORDS_PENDING='ytv_keywords_pending';let keywordsOriginal=null;
function keywordsSelection(v){return typeof v==='string'&&v.length>0&&v.length<=200&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v);}
function keywordsFreeze(v){if(v&&typeof v==='object'){for(const x of Object.values(v))keywordsFreeze(x);Object.freeze(v);}return v;}
function keywordsPayloadProjection(value,keyword,language){
 // Negative recipe validation only: original private ME/HTTP/document ACK remain authority.
const fail = () => { throw Error('Keyword payload unavailable'); };
const record = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : fail();
function boundedKeywordJSON(v, limit = 131072) {
    const raw = JSON.stringify(v);
    if (!raw || new TextEncoder().encode(raw).length > limit)
        fail();
    return v;
}
const count = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : fail();
const text = (v, max) => typeof v === 'string' && v.length <= max && !/[\x00-\x1f\x7f]/.test(v) ? v : fail();
const id = (v) => typeof v === 'string' && /^[\w-]{11}$/.test(v) ? v : fail();
const list = (v, max) => Array.isArray(v) && v.length <= max ? v : fail();
function keywordDate(v, before = Date.now()) {
    const s = text(v, 64), at = Date.parse(s);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s) || !Number.isFinite(at) || at < 0 || at > before)
        fail();
    const [y, m, d] = s.slice(0, 10).split('-').map(Number), date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || Number(s.slice(11, 13)) > 23 || Number(s.slice(14, 16)) > 59 || Number(s.slice(17, 19)) > 59)
        fail();
    return s;
}
const iso = (v, before = Date.now()) => { const s = keywordDate(v, before); if (new Date(s).toISOString() !== s)
    fail(); return s; };
const thumbnail = (v) => { const s = text(v, 2048); if (!s)
    return s; let u; try {
    u = new URL(s);
}
catch {
    return fail();
} if (u.protocol !== 'https:' || u.username || u.password || u.port)
    fail(); return s; };
const buckets = [
    [80, 'Muy Alto', 'Very High', '100K+ busq/mes', '100K+ searches/mo'],
    [60, 'Alto', 'High', '10K-100K busq/mes', '10K-100K searches/mo'],
    [40, 'Medio', 'Medium', '1K-10K busq/mes', '1K-10K searches/mo'],
    [20, 'Bajo', 'Low', '100-1K busq/mes', '100-1K searches/mo'],
    [0, 'Muy Bajo', 'Very Low', '<100 busq/mes', '<100 searches/mo'],
];
const norm = (v) => v > 0 ? Math.min(100, Math.max(0, Math.log10(v) / 7 * 100)) : 0;
function projectedVideo(v, before) {
    const r = record(v);
    return { videoId: id(r.videoId), title: text(r.title, 1000), channelName: text(r.channelName, 1000),
        thumbnail: thumbnail(r.thumbnail), publishedAt: keywordDate(r.publishedAt, before), views: count(r.views), likes: r.likes === null ? null : count(r.likes) };
}
function coverage(v, max, videos) {
    const r = record(v), requestedIds = list(r.requestedIds, max).map(id), unavailableIds = list(r.unavailableIds, max).map(id);
    if (new Set(requestedIds).size !== requestedIds.length || new Set(unavailableIds).size !== unavailableIds.length
        || videos.some(x => !requestedIds.includes(x.videoId) || unavailableIds.includes(x.videoId))
        || new Set(videos.map(x => x.videoId)).size !== videos.length || unavailableIds.some(x => !requestedIds.includes(x))
        || videos.length + unavailableIds.length !== requestedIds.length)
        fail();
    return { requestedIds, unavailableIds };
}
function deriveKeywordPayload(value, keyword, language) {
    const r = record(value);
    boundedKeywordJSON(r);
    if (r.profile !== 'keywords-native-v1' || typeof r.keyword !== 'string' || r.keyword !== r.keyword.trim() || !r.keyword || r.keyword.length > 200
        || /[\x00-\x1f\x7f]/.test(r.keyword) || r.keyword.toLowerCase() !== keyword.toLowerCase() || r.language !== language || !['en', 'es'].includes(language))
        fail();
    const collectedAt = iso(r.collectedAt), at = Date.parse(collectedAt), trendsCollectedAt = iso(r.trendsCollectedAt, at);
    const topVideos = list(r.topVideos, 5).map(x => projectedVideo(x, at)), recentVideos = list(r.recentVideos, 15).map(x => projectedVideo(x, at));
    const cov = record(r.coverage), top = coverage(cov.top, 5, topVideos), recent = coverage(cov.recent, 15, recentVideos);
    const totalResults = count(r.totalResults);
    if (!top.requestedIds.length && totalResults !== 0)
        fail();
    if (topVideos.some((v, i) => i > 0 && v.views > topVideos[i - 1].views))
        fail();
    const relatedKeywords = list(r.relatedKeywords, 8).map(x => { const s = text(x, 200); if (!s || s !== s.trim())
        fail(); return s; });
    if (new Set(relatedKeywords).size !== relatedKeywords.length)
        fail();
    const trendsScore = r.trendsScore;
    if (trendsScore !== null && (!Number.isSafeInteger(trendsScore) || trendsScore < 0 || trendsScore > 100))
        fail();
    const ac = r.autocompleteScore;
    if (typeof ac !== 'number' || !Number.isFinite(ac) || ac < 0 || ac > 100)
        fail();
    const total = topVideos.reduce((n, v) => n + BigInt(v.views), BigInt(0)), avgViews = topVideos.length ? Number((total + BigInt(Math.floor(topVideos.length / 2))) / BigInt(topVideos.length)) : top.unavailableIds.length ? null : 0;
    const ready = topVideos.length > 0 && top.unavailableIds.length === 0;
    let competition = 'unavailable', competitionScore = null, opportunityScore = null;
    let volumeEstimate = null;
    if (ready && avgViews !== null) {
        competition = avgViews > 1000000 || totalResults > 5000000 ? 'high' : avgViews > 100000 || totalResults > 500000 ? 'medium' : 'low';
        competitionScore = competition === 'high' ? Math.min(95, 72 + Math.floor(avgViews / 2000000) * 3) : competition === 'medium' ? Math.min(71, 42 + Math.floor(avgViews / 100000) * 4) : Math.min(41, Math.max(8, Math.floor(avgViews / 5000)));
        opportunityScore = Math.max(5, Math.min(98, 100 - competitionScore + (topVideos[0].views > 500000 ? 12 : topVideos[0].views > 100000 ? 6 : 0)));
        const raw = trendsScore === null ? .50 * norm(avgViews) + .28 * norm(totalResults) + .22 * ac : .35 * norm(avgViews) + .30 * trendsScore + .20 * norm(totalResults) + .15 * ac;
        const score = Math.round(Math.max(0, Math.min(100, raw))), b = buckets.find(x => score >= x[0]);
        volumeEstimate = { score, label: b[1], labelEn: b[2], range: b[3], rangeEn: b[4] };
    }
    const trendingNow = recentVideos.map(v => { const age = Math.max(1, (at - Date.parse(v.publishedAt)) / 3600000); return { ...v, ageHours: Math.round(age), vph: Math.round(v.views / age * 10) / 10 }; }).filter(v => v.ageHours <= 720).sort((a, b) => b.vph - a.vph).slice(0, 6);
    return { profile: 'keywords-native-v1', keyword: r.keyword, language, collectedAt, totalResults, topVideos, recentVideos, trendingNow,
        relatedKeywords, trendsScore: trendsScore, trendsCollectedAt, autocompleteScore: ac, coverage: { top, recent },
        collectionStatus: top.unavailableIds.length || recent.unavailableIds.length ? 'partial' : 'complete', avgViews, competition, competitionScore, opportunityScore, volumeEstimate,
        estimateStatus: !ready ? top.unavailableIds.length ? 'unavailable-partial' : 'unavailable-no-videos' : trendsScore === null ? 'heuristic-partial-unconfirmed' : 'heuristic-unconfirmed' };
}
function sameKeywordValue(actual, expected) {
    if (actual === expected)
        return true;
    if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object')
        return false;
    if (Array.isArray(expected))
        return Array.isArray(actual) && actual.length === expected.length && expected.every((v, i) => sameKeywordValue(actual[i], v));
    if (Array.isArray(actual))
        return false;
    const a = actual, e = expected, keys = Object.keys(e);
    return Object.keys(a).length === keys.length && keys.every(k => Object.hasOwn(a, k) && sameKeywordValue(a[k], e[k]));
}
function projectKeywordPayload(value, keyword, language) {
    const data = deriveKeywordPayload(value, keyword, language), r = record(value);
    if (Object.keys(r).length !== Object.keys(data).length || Object.keys(data).some(k => !Object.hasOwn(r, k)))
        fail();
    for (const k of ['trendingNow', 'collectionStatus', 'avgViews', 'competition', 'competitionScore', 'opportunityScore', 'volumeEstimate', 'estimateStatus'])
        if (!sameKeywordValue(r[k], data[k]))
            fail();
    return data;
}

 return projectKeywordPayload(value,keyword,language);
}
function keywordsProjection(d,own){
 const fail=()=>{throw Error('keywords_unconfirmed');};
 if(!d||Object.keys(d).length!==9||d.readRef!==own.readRef||d.userId!==own.identity.id||d.language!==own.lang||d.keyword!==own.input||typeof d.observedAt!=='string'||!Number.isFinite(Date.parse(d.observedAt))||new Date(d.observedAt).toISOString()!==d.observedAt||Date.parse(d.observedAt)<own.startedAt||Date.parse(d.observedAt)>Date.now()||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()||d.expiresAt>Date.parse(d.observedAt)+25000||d.expiresAt>own.identityReceipt.expiresAt)fail();
 const payload=keywordsPayloadProjection(d.data,own.input,own.lang),at=Date.parse(payload.collectedAt);
 if(d.sourceStatus==='cached-unconfirmed'){const exp=Date.parse(d.cacheExpiresAt);if(typeof d.cacheExpiresAt!=='string'||!Number.isFinite(exp)||new Date(exp).toISOString()!==d.cacheExpiresAt||exp<=Date.now()||exp>at+86400000||at>Date.parse(d.observedAt))fail();own.expiresAt=Math.min(own.expiresAt,exp);}
 else if(d.sourceStatus!=='collected-unconfirmed'||d.cacheExpiresAt!==null)fail();
 return keywordsFreeze({...payload,sourceStatus:d.sourceStatus,cacheExpiresAt:d.cacheExpiresAt});
}
function retireKeywordsFromView(msg,sender){const own=keywordsOriginal;if(own&&bestTimeCaller(sender)&&JSON.stringify([sender.tab.id,sender.frameId,sender.documentId])===own.documentScope&&msg.viewRef===own.viewRef)own.retire();return {retired:!!own?.retired};}
function keywordsCheck(own){
 if(keywordsOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('keywords_unconfirmed');}
}
async function readKeywordsFromView(msg,sender){
 const scope=bestTimeCaller(sender);if(!scope||!keywordsSelection(msg.keyword)||!['en','es'].includes(msg.lang)||!abUuid(msg.viewRef))throw Error('keywords_unconfirmed');
 const snapshot=JSON.stringify([msg.keyword,msg.lang]);
 if(keywordsOriginal){const own=keywordsOriginal;if(!own.retired&&own.scope===scope&&own.viewRef===msg.viewRef&&own.snapshot===snapshot&&own.revision===identityRevision){keywordsCheck(own);return own.wait;}throw Error('keywords_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('keywords_unconfirmed');
 const own={scope,documentScope:JSON.stringify([sender.tab.id,sender.frameId,sender.documentId]),controller:new AbortController(),input:msg.keyword,lang:msg.lang,viewRef:msg.viewRef,snapshot,readRef:crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+60000,expiresAt:Date.now()+60000,retired:false,attempted:false,ready:false,http:null,identity:null};keywordsOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});own.retire=()=>{if(!own.retired){own.retired=true;own.controller.abort();rejectWait(Error('keywords_unconfirmed'));}};own.timer=setTimeout(own.retire,60000);const check=()=>keywordsCheck(own);
 const producer=(async()=>{
  const prior=await chrome.storage.local.get(KEYWORDS_PENDING);check();if(Object.hasOwn(prior,KEYWORDS_PENDING))throw Error('keywords_unconfirmed');
  const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!identity||!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('keywords_unconfirmed');
  own.attempted=true;await chrome.storage.local.set({[KEYWORDS_PENDING]:{readRef:own.readRef,viewRef:own.viewRef,input:own.input,lang:own.lang}});check();
  const row=await chrome.storage.local.get(KEYWORDS_PENDING);check();if(row[KEYWORDS_PENDING]?.readRef!==own.readRef||row[KEYWORDS_PENDING]?.viewRef!==own.viewRef||row[KEYWORDS_PENDING]?.input!==own.input||row[KEYWORDS_PENDING]?.lang!==own.lang)throw Error('keywords_unconfirmed');
  const {res,data}=await apiFetch(API_BASE+'/api/research/keywords',{method:'POST',signal:own.controller.signal,credentials:'omit',cache:'no-store',timeoutMs:Math.min(25000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:256*1024,observeOriginal:p=>{own.http=p;},headers:{Authorization:'Bearer '+receipt.token,'X-YTV-Read-Ref':own.readRef,'Content-Type':'application/json'},body:JSON.stringify({keyword:own.input,lang:own.lang})});check();
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('keywords_unconfirmed');
  let result;if(res.status===200){result={outcome:'analysis',data:keywordsProjection(data,own)};own.expiresAt=Math.min(own.expiresAt,data.expiresAt);}else{const known={Unauthorized:401,invalid_keyword:400};if(!data||known[data.error]!==res.status)throw Error('keywords_unconfirmed');result={outcome:'rejected',code:data.error==='Unauthorized'?'not_logged_in':data.error};}
  own.data=Object.freeze({readRef:own.readRef,viewRef:own.viewRef,input:own.input,language:own.lang,expiresAt:own.expiresAt,...result});own.ready=true;check();return own.data;
 })();
 void producer.catch(()=>{own.retire();clearTimeout(own.timer);}).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);if(keywordsOriginal===own&&!own.attempted){keywordsOriginal=null;clearTimeout(own.timer);}}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeKeywords(msg,sender){
 const own=keywordsOriginal;if(!own||!own.ready||bestTimeCaller(sender)!==own.scope||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef)throw Error('keywords_unconfirmed');const check=()=>keywordsCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('keywords_unconfirmed');const row=await chrome.storage.local.get(KEYWORDS_PENDING);check();if(row[KEYWORDS_PENDING]?.readRef!==own.readRef||row[KEYWORDS_PENDING]?.viewRef!==own.viewRef||row[KEYWORDS_PENDING]?.input!==own.input||row[KEYWORDS_PENDING]?.lang!==own.lang)throw Error('keywords_unconfirmed');await chrome.storage.local.remove(KEYWORDS_PENDING);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==own.identityReceipt.token)throw Error('keywords_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();clearTimeout(own.timer);keywordsOriginal=null;return Object.freeze({readRef:own.readRef,viewRef:own.viewRef,closed:true});})().catch(error=>{own.retire();clearTimeout(own.timer);throw error;});return own.acknowledging;
}

// A persisted marker denies a fresh dispatch. Only this live worker owns the
// identity, HTTP original and matching native document acknowledgement.
const GENERATION_PENDING='ytv_generation_pending';let generationOriginal=null;
function generationInput(msg){
 if(typeof msg.template!=='string'||!msg.template||msg.template.length>128||!['en','es'].includes(msg.lang)||!msg.inputs||typeof msg.inputs!=='object'||Array.isArray(msg.inputs)||Object.keys(msg.inputs).length>64||Object.entries(msg.inputs).some(([k,v])=>k.length>128||typeof v!=='string'||v.length>(k==='_previousContent'?32000:500)))throw Error('generation_input_changed');
 const input=Object.freeze({template:msg.template,inputs:Object.freeze({...msg.inputs}),lang:msg.lang});const body=JSON.stringify(input);if(new TextEncoder().encode(body).length>131072)throw Error('generation_input_changed');return {input,body,snapshot:JSON.stringify([input.template,Object.keys(input.inputs).sort().map(k=>[k,input.inputs[k]]),input.lang])};
}
function generationCheck(own){
 if(generationOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('generation_unconfirmed');}
}
function retireGenerationFromView(msg,sender){const own=generationOriginal;if(own&&bestTimeCaller(sender)&&JSON.stringify([sender.tab.id,sender.frameId,sender.documentId])===own.documentScope&&msg.viewRef===own.viewRef)own.retire();return {retired:!!own?.retired};}
async function generateFromDocument(msg,sender){
 const scope=bestTimeCaller(sender);if(!scope||!abUuid(msg.viewRef))throw Error('generation_unconfirmed');const {input,body,snapshot}=generationInput(msg);
 if(generationOriginal){const own=generationOriginal;if(!own.retired&&own.scope===scope&&own.viewRef===msg.viewRef&&own.snapshot===snapshot){generationCheck(own);return own.wait;}throw Error('generation_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('generation_unconfirmed');
 const own={scope,documentScope:JSON.stringify([sender.tab.id,sender.frameId,sender.documentId]),input,body,snapshot,viewRef:msg.viewRef,readRef:crypto.randomUUID(),key:'ext-'+crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+60000,expiresAt:Date.now()+60000,controller:new AbortController(),retired:false,attempted:false,ready:false,http:null,identity:null};generationOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});own.retire=()=>{if(!own.retired){own.retired=true;own.controller.abort();rejectWait(Error('generation_unconfirmed'));}};own.timer=setTimeout(own.retire,60000);const check=()=>generationCheck(own),markerMatches=row=>row?.key===own.key&&row?.readRef===own.readRef&&row?.viewRef===own.viewRef;
 own.markerMatches=markerMatches;
 const producer=(async()=>{
  const prior=await chrome.storage.local.get(GENERATION_PENDING);check();if(Object.hasOwn(prior,GENERATION_PENDING))throw Error('generation_unconfirmed');
  const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('generation_unconfirmed');
  own.attempted=true;await chrome.storage.local.set({[GENERATION_PENDING]:{key:own.key,readRef:own.readRef,viewRef:own.viewRef}});check();const row=await chrome.storage.local.get(GENERATION_PENDING);check();if(!markerMatches(row[GENERATION_PENDING]))throw Error('generation_unconfirmed');
  const {res,data}=await apiFetch(API_BASE+'/api/generate',{method:'POST',credentials:'omit',cache:'no-store',signal:own.controller.signal,timeoutMs:Math.min(55000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:256*1024,observeOriginal:p=>{own.http=p;},headers:{'Content-Type':'application/json',Authorization:'Bearer '+receipt.token,'Idempotency-Key':own.key,'X-YTV-Read-Ref':own.readRef},body});check();
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('generation_unconfirmed');
  // Server expiry is a negative bound on this HTTP result, not an extension
  // of the client horizon captured before ME. A slow ME consumes that horizon.
  const g=data?.generation;if(!g||g.readRef!==own.readRef||g.operationKey!==own.key||g.userId!==identity.id||g.template!==input.template||g.language!==input.lang||!Number.isSafeInteger(g.expiresAt)||g.expiresAt<=Date.now()||g.expiresAt>Date.now()+55000||g.expiresAt>receipt.expiresAt)throw Error('generation_unconfirmed');
  own.expiresAt=Math.min(own.expiresAt,g.expiresAt);let result;
  if(res.status===200){if(typeof data.content!=='string'||!data.content.trim()||data.content.length>64000||typeof data.truncated!=='boolean')throw Error('generation_unconfirmed');result={outcome:'generated',content:data.content,truncated:data.truncated};}
  else {const known={quota_free:429,quota_pro:429,pro_required:403};if(!Object.hasOwn(known,data.code)||known[data.code]!==res.status||data.limit!==undefined&&(!Number.isSafeInteger(data.limit)||data.limit<0))throw Error('generation_unconfirmed');result={outcome:'rejected',code:data.code,...(data.limit===undefined?{}:{limit:data.limit})};}
  own.data=Object.freeze({key:own.key,readRef:own.readRef,viewRef:own.viewRef,template:input.template,language:input.lang,expiresAt:own.expiresAt,...result});own.ready=true;check();return own.data;
 })();
 void producer.catch(()=>{own.retire();clearTimeout(own.timer);}).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);if(generationOriginal===own&&!own.attempted){generationOriginal=null;clearTimeout(own.timer);}}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeGeneration(msg,sender){
 const own=generationOriginal;if(!own||!own.ready||bestTimeCaller(sender)!==own.scope||msg.key!==own.key||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef)throw Error('generation_unconfirmed');const check=()=>generationCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('generation_unconfirmed');const row=await chrome.storage.local.get(GENERATION_PENDING);check();if(!own.markerMatches(row[GENERATION_PENDING]))throw Error('generation_unconfirmed');await chrome.storage.local.remove(GENERATION_PENDING);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==own.identityReceipt.token)throw Error('generation_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();clearTimeout(own.timer);generationOriginal=null;return Object.freeze({key:own.key,readRef:own.readRef,viewRef:own.viewRef,closed:true});})().catch(error=>{own.retire();clearTimeout(own.timer);throw error;});return own.acknowledging;
}

const COACH_PENDING='ytv_coach_pending';let coachOriginal=null,coachConversation=null;
function coachInput(msg){
 if(typeof msg.message!=='string'||!msg.message.trim()||msg.message.length>2000||!['create','analyze','optimize','research'].includes(msg.mode)||!['en','es'].includes(msg.lang)||typeof msg.pageContext!=='string'||msg.pageContext.length>600||!Array.isArray(msg.context)||msg.context.length>10||msg.context.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>2000)||msg.context[0]?.role==='assistant')throw Error('coach_input_changed');
 const input=Object.freeze({message:msg.message.trim(),context:Object.freeze(msg.context.map(m=>Object.freeze({role:m.role,content:m.content}))),mode:msg.mode,lang:msg.lang,pageContext:msg.pageContext.trim()});const body=JSON.stringify(input);if(new TextEncoder().encode(body).length>131072)throw Error('coach_input_changed');return {input,body,snapshot:body};
}
function coachCheck(own){
 if(coachOriginal!==own||own.retired||own.revision!==identityRevision||passwordLoginOriginal||tokenMutationOriginal||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||own.identity&&identityReadReceipts.get(own.identity)!==own.identityReceipt){own.retire();throw Error('coach_unconfirmed');}
}
function retireCoachFromView(msg,sender){const own=coachOriginal;if(own&&bestTimeCaller(sender)&&JSON.stringify([sender.tab.id,sender.frameId,sender.documentId])===own.documentScope&&msg.viewRef===own.viewRef&&msg.threadRef===own.threadRef)own.retire();return {retired:!!own?.retired};}
async function sendCoachFromDocument(msg,sender){
 const scope=bestTimeCaller(sender);if(!scope||!abUuid(msg.viewRef)||!abUuid(msg.threadRef))throw Error('coach_unconfirmed');const {input,body,snapshot}=coachInput(msg);
 if(coachOriginal){const own=coachOriginal;if(!own.retired&&own.scope===scope&&own.viewRef===msg.viewRef&&own.threadRef===msg.threadRef&&own.snapshot===snapshot){coachCheck(own);return own.wait;}throw Error('coach_unconfirmed');}
 if(passwordLoginOriginal||tokenMutationOriginal)throw Error('coach_unconfirmed');
 const own={scope,documentScope:JSON.stringify([sender.tab.id,sender.frameId,sender.documentId]),input,body,snapshot,viewRef:msg.viewRef,threadRef:msg.threadRef,readRef:crypto.randomUUID(),key:'ext-'+crypto.randomUUID(),revision:identityRevision,startedAt:Date.now(),deadline:performance.now()+60000,expiresAt:Date.now()+60000,controller:new AbortController(),retired:false,attempted:false,ready:false,http:null,identity:null};coachOriginal=own;
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});own.retire=()=>{if(!own.retired){own.retired=true;own.controller.abort();rejectWait(Error('coach_unconfirmed'));}};own.timer=setTimeout(own.retire,60000);const check=()=>coachCheck(own),markerMatches=row=>row?.key===own.key&&row?.readRef===own.readRef&&row?.viewRef===own.viewRef&&row?.threadRef===own.threadRef;
 own.markerMatches=markerMatches;
 const producer=(async()=>{
  const prior=await chrome.storage.local.get(COACH_PENDING);check();if(Object.hasOwn(prior,COACH_PENDING))throw Error('coach_unconfirmed');
  const identity=await getExtensionIdentity();check();const receipt=identity&&identityReadReceipts.get(identity);if(!receipt||receipt.revision!==own.revision)throw Error('not_logged_in');own.identity=identity;own.identityReceipt=receipt;own.expiresAt=Math.min(own.expiresAt,receipt.expiresAt);check();
  const previous=coachConversation;own.previous=previous;
  if(previous&&previous.threadRef===own.threadRef){if(previous.scope!==scope||previous.revision!==own.revision||previous.token!==receipt.token||previous.ownerId!==identity.id||previous.lang!==input.lang||JSON.stringify(previous.history)!==JSON.stringify(input.context))throw Error('coach_unconfirmed');}
  else if(input.context.length)throw Error('coach_unconfirmed');
  const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==receipt.token)throw Error('coach_unconfirmed');
  own.attempted=true;await chrome.storage.local.set({[COACH_PENDING]:{key:own.key,readRef:own.readRef,viewRef:own.viewRef,threadRef:own.threadRef}});check();const row=await chrome.storage.local.get(COACH_PENDING);check();if(!markerMatches(row[COACH_PENDING]))throw Error('coach_unconfirmed');
  const {res,data}=await apiFetch(API_BASE+'/api/coach',{method:'POST',credentials:'omit',cache:'no-store',signal:own.controller.signal,timeoutMs:Math.min(55000,Math.max(1,Math.floor(own.deadline-performance.now()))),maxResponseBytes:256*1024,observeOriginal:p=>{own.http=p;},headers:{'Content-Type':'application/json',Authorization:'Bearer '+receipt.token,'Idempotency-Key':own.key,'X-YTV-Read-Ref':own.readRef},body});check();
  const current=await chrome.storage.local.get('ytv_token');check();if(current.ytv_token!==receipt.token)throw Error('coach_unconfirmed');
  // Server expiry is a negative bound on this HTTP result, not an extension
  // of the client horizon captured before ME. A slow ME consumes that horizon.
  const g=data?.coach;if(!g||g.readRef!==own.readRef||g.operationKey!==own.key||g.userId!==identity.id||g.mode!==input.mode||g.language!==input.lang||!Number.isSafeInteger(g.expiresAt)||g.expiresAt<=Date.now()||g.expiresAt>Date.now()+55000||g.expiresAt>receipt.expiresAt)throw Error('coach_unconfirmed');
  own.expiresAt=Math.min(own.expiresAt,g.expiresAt);let result;
  if(res.status===200){if(typeof data.reply!=='string'||!data.reply.trim()||data.reply.length>64000||Object.keys(data).some(k=>!['reply','coach'].includes(k)))throw Error('coach_unconfirmed');result={outcome:'replied',reply:data.reply};}
  else {const known={pro_required:403,throttled:429};if(!Object.hasOwn(known,data.error)||known[data.error]!==res.status||Object.keys(data).some(k=>!['error','coach'].includes(k)))throw Error('coach_unconfirmed');result={outcome:'rejected',code:data.error};}
  own.data=Object.freeze({key:own.key,readRef:own.readRef,viewRef:own.viewRef,threadRef:own.threadRef,mode:input.mode,language:input.lang,expiresAt:own.expiresAt,...result});own.ready=true;check();return own.data;
 })();
 void producer.catch(()=>{own.retire();clearTimeout(own.timer);}).finally(async()=>{if(own.http)await Promise.allSettled([own.http]);if(coachOriginal===own&&!own.attempted){coachOriginal=null;clearTimeout(own.timer);}}).catch(()=>{});own.wait=Promise.race([producer,stopped]);return own.wait;
}
async function acknowledgeCoach(msg,sender){
 const own=coachOriginal;if(!own||!own.ready||bestTimeCaller(sender)!==own.scope||msg.key!==own.key||msg.readRef!==own.readRef||msg.viewRef!==own.viewRef||msg.threadRef!==own.threadRef)throw Error('coach_unconfirmed');const check=()=>coachCheck(own);check();if(own.acknowledging)return own.acknowledging;
 own.acknowledging=(async()=>{const token=await chrome.storage.local.get('ytv_token');check();if(token.ytv_token!==own.identityReceipt.token)throw Error('coach_unconfirmed');const row=await chrome.storage.local.get(COACH_PENDING);check();if(!own.markerMatches(row[COACH_PENDING]))throw Error('coach_unconfirmed');await chrome.storage.local.remove(COACH_PENDING);check();const finalToken=await chrome.storage.local.get('ytv_token');check();if(finalToken.ytv_token!==own.identityReceipt.token)throw Error('coach_unconfirmed');if(own.http)await Promise.allSettled([own.http]);check();if(coachConversation!==own.previous)throw Error('coach_unconfirmed');coachConversation=Object.freeze({scope:own.scope,threadRef:own.threadRef,revision:own.revision,token:own.identityReceipt.token,ownerId:own.identity.id,lang:own.input.lang,history:own.data.outcome==='replied'?Object.freeze([...own.input.context,{role:'user',content:own.input.message},{role:'assistant',content:own.data.reply.slice(0,2000)}].slice(-10).map(m=>Object.freeze({...m}))):own.input.context});clearTimeout(own.timer);coachOriginal=null;return Object.freeze({key:own.key,readRef:own.readRef,viewRef:own.viewRef,threadRef:own.threadRef,closed:true});})().catch(error=>{own.retire();clearTimeout(own.timer);throw error;});return own.acknowledging;
}

chrome.runtime.onInstalled?.addListener(({ reason }) => {
  if (reason !== 'install') return;
  const url = new URL(API_BASE + '/extension');
  url.searchParams.set('utm_source', 'cws_install');
  const ref = crypto.randomUUID();
  url.searchParams.set('install_ref', ref);
  void chrome.storage.local?.set({ ytv_guide: { ref, step: 'welcome' } }).catch(() => {});
  url.searchParams.set('lang', browserLocale());
  void chrome.tabs.create({ url: url.href }).catch(() => {});
});

// Serialize transitions across YouTube tabs. No URLs or video IDs in analytics.
let guideQueue = Promise.resolve();
const guideSteps = ['welcome', 'video', 'seo', 'comparator'];
async function advanceGuide(msg, sender) {
  if (sender.frameId !== 0 || typeof msg.completed !== 'boolean') return false;
  const url = new URL(sender.url);
  const { ytv_guide: state } = await chrome.storage.local.get('ytv_guide');
  if (!state || !guideSteps.includes(msg.step) || state.step !== msg.step) return false;
  if (state.step === 'welcome') {
    if (url.origin !== API_BASE || url.pathname !== '/extension' || url.searchParams.get('install_ref') !== state.ref) return false;
  } else if (url.origin !== 'https://www.youtube.com' || !bestTimeCaller(sender)) return false;
  const step = msg.completed && guideSteps[guideSteps.indexOf(msg.step) + 1];
  await chrome.storage.local.set({ ytv_guide: step ? { ref: state.ref, step } : null });
  void apiFetch(API_BASE + '/api/track', {
    method: 'POST', credentials: 'omit', cache: 'no-store', timeoutMs: 3000, maxResponseBytes: 4096,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event: 'onboarding_step', source: 'extension', ref: state.ref, step: msg.step, completed: msg.completed }),
  }).catch(() => {});
  return true;
}

async function handleMessage(msg,sender) {
  if (msg.type === 'GUIDE_STEP') {
    guideQueue = guideQueue.then(() => advanceGuide(msg, sender)).catch(() => false);
    return guideQueue;
  }
  if (msg.type === 'OPEN_POPUP_PRO' && dailyIdeasCaller(sender)?.popup === false) {
    popupProUntil = Date.now() + 15000;
    try { await chrome.action.openPopup(); return true; }
    catch { popupProUntil = 0; return false; }
  }
  if (msg.type === 'TAKE_POPUP_PRO' && dailyIdeasCaller(sender)?.popup) {
    const requested = Date.now() < popupProUntil;
    popupProUntil = 0;
    return requested;
  }
  if (msg.type === 'CLAIM_VALUE_OFFER' || msg.type === 'UPDATE_VALUE_OFFER') return updateValueOffer(msg, sender);
  if (msg.type === 'TRACK_COMPARATOR' && bestTimeCaller(sender) &&
      ['comparator_opened', 'comparator_limit_hit'].includes(msg.event) && msg.lang && uiLocale(msg.lang) === msg.lang) {
    const token = await getToken();
    if (token) await trackExtensionEvent(token, { event: msg.event, moment: 'comparator', lang: msg.lang, ref: crypto.randomUUID() }).catch(() => {});
    return { ok: true };
  }
  if (msg.type === 'TRACK_UPGRADE') {
    try {
      if (!dailyIdeasCaller(sender)) return { ok: true };
      const token = await getToken();
      if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return { ok: true };
      await trackExtensionEvent(token, { event: msg.event, feature: msg.feature, ref: msg.ref });
    } catch {
      // A best-effort event is independent of the extension UI.
    }
    return { ok: true };
  }
  if (msg.type === 'COACH') return sendCoachFromDocument(msg,sender);
  if (msg.type === 'COACH_ACK') return acknowledgeCoach(msg,sender);
  if (msg.type === 'COACH_RETIRE') return retireCoachFromView(msg,sender);
  if (msg.type === 'GENERATE') return generateFromDocument(msg,sender);
  if (msg.type === 'GENERATE_ACK') return acknowledgeGeneration(msg,sender);
  if (msg.type === 'GENERATE_RETIRE') return retireGenerationFromView(msg,sender);
  if (msg.type === 'KEYWORDS') return readKeywordsFromView(msg,sender);
  if (msg.type === 'KEYWORDS_ACK') return acknowledgeKeywords(msg,sender);
  if (msg.type === 'KEYWORDS_RETIRE') return retireKeywordsFromView(msg,sender);
  if (msg.type === 'COMPETITOR') return readCompetitorFromView(msg,sender);
  if (msg.type === 'COMPETITOR_ACK') return acknowledgeCompetitor(msg,sender);
  if (msg.type === 'AB_CREATE') return createAbFromView(msg,sender);
  if (msg.type === 'AB_CREATE_ACK') return acknowledgeAbCreate(msg,sender);
  if (msg.type === 'BEST_TIME') return getBestTime(msg,sender);
  if (msg.type === 'BEST_TIME_USE') return getBestTimeUse(msg,sender);
  if (msg.type === 'BEST_TIME_USE_ACK') return acknowledgeBestTimeUse(msg,sender);
  if (msg.type === 'DAILY_IDEAS') return readDailyIdeas(msg,sender);
  if (msg.type === 'DAILY_IDEAS_ACK') return acknowledgeDailyIdeas(msg,sender);
  if (msg.type === 'DAILY_IDEAS_RETIRE') return retireDailyIdeasFromView(msg,sender);
  if (msg.type === 'SEO_LIVE') return runSeoLive(msg,sender);
  if (msg.type === 'SEO_LIVE_ACK') return acknowledgeSeoLive(msg,sender);
  if (msg.type === 'SEO_LIVE_RETIRE') return retireSeoLiveFromView(msg,sender);
  if (msg.type === 'CHANNEL_STATS') return getChannelStats(msg,sender);
  if (msg.type === 'CHANNEL_STATS_ACK') return acknowledgeChannelStats(msg,sender);
  if (msg.type === 'CHANNEL_STATS_RETIRE') return retireChannelStatsFromView(msg,sender);
  if (msg.type === 'SEO_QUICK') return runSeoQuick(msg);
  if (msg.type === 'COMMENTS') return runComments(msg);
  if (msg.type === 'VALUE_CHECKOUT') return openValueCheckout(msg, sender);
  if (msg.type === 'QUOTA_CHECKOUT') return openQuotaCheckout(msg,sender);
  if (msg.type === 'GET_FOUNDER_OFFER') return getFounderOffer(msg, sender);
  if (msg.type === 'VIDEO_BATCH') return runVideoBatch(msg);
  if (msg.type === 'SCORECARD') return runScorecard(msg);
  if (msg.type === 'GET_USER') return getUserForView(msg, sender);
  if (msg.type === 'STORE_TOKEN' || msg.type === 'LOGOUT') return mutateExtensionToken(msg);
  if (msg.type === 'LOGIN') return passwordLogin(msg);

  switch (msg.type) {

    case 'HAS_TOKEN': {
      const token = await getToken();
      return { hasToken: !!token };
    }

    case 'SET_LANG': {
      const locale = uiLocale(msg.lang);
      if (!locale) return { ok: false };
      await chrome.storage.local.set({ ytv_lang: locale });
      return { ok: true };
    }

    case 'GET_LANG': {
      const locale = await getUiLocale();
      const catalogs = typeof extensionLocale === 'undefined' ? { locale } : await extensionLocale.catalogs(locale);
      return { lang: locale === 'es' ? 'es' : 'en', ...catalogs };
    }

    // Reading a stored batch does not authorize badge/seen activity.
    case 'IDEAS_BADGE':
    case 'CLEAR_IDEAS_BADGE':
      throw Error('ideas_activity_unconfirmed');

    default:
      throw new Error('Unknown message: ' + msg.type);
  }
}
