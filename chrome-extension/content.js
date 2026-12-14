'use strict';

// ============================================================
// i18n
// ============================================================

let _lang = 'en';
let uiLanguage = 'en';

function t(es, en) {
  return typeof extensionLocale === 'undefined' ? (_lang === 'es' ? es : en) : extensionLocale.fromCopy(es, en);
}
function webHref(value) {
  return typeof extensionLocale === 'undefined' ? value : extensionLocale.webUrl(value, uiLanguage);
}

async function initLang() {
  try {
    const res = await sendMsg({ type: 'GET_LANG' });
    uiLanguage = typeof extensionLocale === 'undefined' ? (res?.lang || 'en') : extensionLocale.activate(res);
  } catch {
    uiLanguage = typeof extensionLocale === 'undefined' ? 'en' : extensionLocale.activate();
  }
  _lang = uiLanguage === 'es' ? 'es' : 'en';
}

// ============================================================
// Centralized DOM selectors (v2.5.0 — B2 of the 2026-07-03 code review)
// YouTube/Studio change their markup without notice (it happened in May 2026 with the
// homepage thumbnail DOM). Keeping every selector here means a future breakage is a
// one-place fix instead of a hunt across the file.
// ============================================================

const SELECTORS = {
  yt: {
    videoSecondary: '#secondary-inner, #secondary, ytd-watch-next-secondary-results-renderer',
    searchResults: 'ytd-search #contents, ytd-section-list-renderer #contents',
    channelHeader: '#channel-header-container, ytd-c4-tabbed-header-renderer, #header-container',
    videoTitle: [
      'ytd-watch-metadata h1 yt-formatted-string',
      'h1.ytd-video-primary-info-renderer yt-formatted-string',
      '#title h1 yt-formatted-string',
      'h1.style-scope.ytd-watch-metadata',
    ],
    channelLink: [
      '#owner #channel-name a',
      'ytd-video-owner-renderer #channel-name a',
      'ytd-channel-name a',
      '#upload-info #channel-name a',
    ],
    thumbSelector: 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer',
  },
  studio: {
    navPanel: '#navigation-panel, ytcp-navigation-drawer, .left-nav-area',
    metadataEditor: '#details, ytcp-video-metadata-editor, .metadata-editor',
    titleField: '#title-textarea #textbox, ytcp-social-suggestion-input #textbox',
    descField: '#description-textarea #textbox, [aria-label*="description" i] #textbox',
    tagChips: 'ytcp-chip-bar ytcp-chip-bar-item, .tag-chip',
    // NOT [class*="video-row"] — Polymer adds `style-scope ytcp-video-row` to every
    // descendant of a row, so that pattern matched hundreds of inner cells, not the rows
    // (it put the badge in the comments cell and left orphan spinners everywhere).
    videoRows: 'ytcp-video-row, div.video-row',
    // The row's title link carries /video/{id}/edit. The badge is placed in the
    // checkbox column (dead space, overflow:visible all the way up so nothing clips).
    videoRowTitle: 'a#video-title, a[href*="/video/"][href*="/edit"]',
    videoRowCheckCell: 'div.tablecell-selection, .cell-body.tablecell-selection',
    uploadDialog: 'ytcp-uploads-dialog',
  },
  // NOTE: no `shorts` selector set on purpose. The Shorts panels are mounted on
  // document.body with fixed positioning and only need the videoId from the URL —
  // the reel feed's internal DOM (the least stable markup on youtube.com) is never touched.
};

// ============================================================
// Helpers
// ============================================================

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return Math.round(n / 1_000) + 'K';
  return String(n);
}

// El popup manda esto tras "Mostrar ideas de hoy" (ver popup.js) para
// refrescar una pestaña de YouTube que YA estaba abierta — sin esto, borrar
// la marca de "descartado" en storage no hacía nada visible hasta la
// siguiente navegación real (recarga o clic en un enlace), que es lo que
// reportó Javier como "pulsé y no reapareció".
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'YTV_RECHECK_IDEAS') { mountShell(); openShell('ideas'); }
});

function sendRawMsg(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, response => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (response?.error) {
        const err = new Error(response.error);
        err.limit = response.limit; // AB_CREATE / max_active_tests
        return reject(err);
      }
      resolve(response);
    });
  });
}

// Public data and business keys cannot rebuild an original view or retry a
// generation. A lost HTTP/Chrome/storage acknowledgement keeps exclusion.
function sendMsg(msg){return sendRawMsg(msg);}
const generationViewDisplays=new Map(),generationViewReceipts=new WeakMap();let generationViewRevision=0;
function generationViewCurrent(data){const own=data&&generationViewReceipts.get(data);if(!own)return false;try{own.check();return own.closed&&own.data===data;}catch{return false;}}
function retireGenerationDisplays(){generationViewRevision++;for(const own of generationViewDisplays.values())own.retire();}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang')))retireGenerationDisplays();});
document.addEventListener('yt-navigate-finish',()=>{for(const own of generationViewDisplays.values())if(!own.scope())own.retire();});
for(const event of ['input','change'])document.addEventListener(event,()=>{for(const own of generationViewDisplays.values())if(!own.scope())own.retire();});
function paintGeneration(owner,data,html){
  const own=data&&generationViewReceipts.get(data);
  if(!generationViewCurrent(data)||own.owner!==owner)return false;
  owner.innerHTML=html+(data.outcome==='generated'&&data.truncated?'<div class="ytv-hint">'+t('Resultado parcial. No se continuará automáticamente.','Partial result. It will not continue automatically.')+'</div>':'');
  own.nodes.push(...owner.children);
  if (data.outcome === 'rejected' && typeof extensionUpgradeTracking !== 'undefined') {
    extensionUpgradeTracking.observe(owner.querySelector('.ytv-cta-link'), 'generate');
  }
  return true;
}
function generateForView(owner,msg,coherent=()=>true){
 const input={template:msg.template,inputs:{...msg.inputs},lang:msg.lang||_lang};
 if(typeof input.template!=='string'||!input.template||!['en','es'].includes(input.lang)||!msg.inputs||typeof msg.inputs!=='object'||Array.isArray(msg.inputs)||Object.values(input.inputs).some(v=>typeof v!=='string'))return Promise.reject(Error('generation_input_changed'));
 Object.freeze(input.inputs);Object.freeze(input);const snapshot=JSON.stringify([input.template,Object.keys(input.inputs).sort().map(k=>[k,input.inputs[k]]),input.lang]),old=generationViewDisplays.get(owner);
 if(old&&!old.closed){if(old.snapshot===snapshot&&old.scope())return old.wait;return Promise.reject(Error('generation_unconfirmed'));}
 old?.retire();const own={owner,input,snapshot,href:location.href,revision:generationViewRevision,viewRef:crypto.randomUUID(),startedAt:Date.now(),deadline:performance.now()+60000,retired:false,closed:false,data:null,nodes:[]};generationViewDisplays.set(owner,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>generationViewDisplays.get(owner)===own&&owner.isConnected&&location.href===own.href&&own.revision===generationViewRevision&&_lang===input.lang&&coherent();
 own.retire=()=>{if(!own.retired){own.retired=true;void sendMsg({type:'GENERATE_RETIRE',viewRef:own.viewRef}).catch(()=>{});rejectWait(Error('generation_unconfirmed'));}clearTimeout(own.timer);own.observer?.disconnect();for(const node of own.nodes.splice(0))if(node.isConnected&&owner.contains(node))node.remove();};
 own.check=()=>{if(!own.scope()||performance.now()>=own.deadline||Date.now()<own.startedAt||own.data&&own.data.expiresAt<=Date.now())own.retire();if(own.retired)throw Error('generation_unconfirmed');};
 own.timer=setTimeout(own.retire,60000);own.observer=new MutationObserver(()=>{try{own.check();}catch{}});own.observer.observe(document.body,{childList:true,subtree:true});
 const producer=(async()=>{
  own.check();const data=await Promise.race([sendMsg({type:'GENERATE',...input,viewRef:own.viewRef}),stopped]);own.check();
  if(!data||data.viewRef!==own.viewRef||data.template!==input.template||data.language!==input.lang||typeof data.key!=='string'||!/^ext-[a-f0-9-]{36}$/.test(data.key)||typeof data.readRef!=='string'||!/^[a-f0-9-]{36}$/.test(data.readRef)||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.startedAt+60000||!['generated','rejected'].includes(data.outcome)||data.outcome==='generated'&&(typeof data.content!=='string'||!data.content.trim()||data.content.length>64000||typeof data.truncated!=='boolean')||data.outcome==='rejected'&&!['quota_free','quota_pro','pro_required'].includes(data.code))throw Error('generation_unconfirmed');
  Object.freeze(data);own.data=data;own.check();const ack=await Promise.race([sendMsg({type:'GENERATE_ACK',key:data.key,readRef:data.readRef,viewRef:own.viewRef}),stopped]);own.check();if(!ack||ack.key!==data.key||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef||ack.closed!==true)throw Error('generation_unconfirmed');
  own.closed=true;generationViewReceipts.set(data,own);clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),data.expiresAt-Date.now())));return data;
 })();own.wait=producer.catch(e=>{own.retire();throw e;});return own.wait;
}

function waitForEl(selector, timeout = 6000) {
  return new Promise((resolve, reject) => {
    const el = document.querySelector(selector);
    if (el) return resolve(el);
    const obs = new MutationObserver(() => {
      const found = document.querySelector(selector);
      if (found) { obs.disconnect(); resolve(found); }
    });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { obs.disconnect(); reject(new Error(`${selector} not found`)); }, timeout);
  });
}

function firstMatch(selectors) {
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  return null;
}

// ============================================================
// Page detection
// ============================================================

function getPageType() {
  const p = window.location.pathname;
  const s = window.location.search;
  if (p === '/watch' && s.includes('v=')) return 'video';
  if (p.startsWith('/shorts/')) return 'shorts';
  if (p === '/results' && s.includes('search_query=')) return 'search';
  if (/^\/@|^\/channel\/|^\/c\//.test(p)) return 'channel';
  if (p === '/' || p.startsWith('/feed/')) return 'home';
  return null;
}

function getVideoId() {
  return new URLSearchParams(window.location.search).get('v') || '';
}

function getShortsVideoId() {
  const m = window.location.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : '';
}

function getVideoInfo() {
  const titleEl = firstMatch(SELECTORS.yt.videoTitle);
  const title = titleEl?.textContent?.trim() || document.title.replace(' - YouTube', '').trim();

  const channelLinkEl = firstMatch(SELECTORS.yt.channelLink);
  const channelName = channelLinkEl?.textContent?.trim() || '';
  const channelUrl = channelLinkEl?.href || '';

  return { title, channelName, channelUrl };
}

function getSearchQuery() {
  return new URLSearchParams(window.location.search).get('search_query') || '';
}

// ============================================================
// Unified panel shell (v2.7)
// ------------------------------------------------------------
// One persistent launcher + tabbed panel, mounted once on document.body and
// present on EVERY youtube.com / studio.youtube.com page. Replaces the old
// per-surface panels (injectVideoPanel / injectSearchPanel / injectChannelPanel /
// injectChannelStats / injectDailyIdeasPanel / injectLoggedOutPanel), each of
// which had its own header and mount point and made the extension feel scattered.
// The "Esta página" tab is refreshed on SPA navigation; "Tu canal" and "Ideas"
// are the same everywhere. Studio's inline SEO panel stays where it is (next to
// the title field, by design).
// ============================================================

const SHELL_TABS = [
  { id: 'page', es: 'Esta página', en: 'This page' },
  { id: 'channel', es: 'Tu canal', en: 'Your channel' },
  { id: 'ideas', es: 'Ideas', en: 'Ideas' },
  { id: 'coach', es: 'Coach', en: 'Coach' },
];

const shellState = { open: false, tab: 'page', mounted: false };
// Rendered-content cache so switching tabs doesn't wipe results. `page` holds the
// URL key it was last rendered for (re-render only when the page changed);
// `channel`/`ideas`/`coach` are booleans (render once per shell lifetime — the
// Coach keeps its whole conversation for the session).
const shellRendered = { page: null, channel: false, ideas: false, coach: false };

function shellEls() {
  const root = document.getElementById('ytv-shell');
  if (!root) return null;
  return {
    root,
    body: root.querySelector('#ytv-shell-body'),
    foot: root.querySelector('#ytv-shell-foot'),
    tabs: root.querySelector('#ytv-shell-tabs'),
    pane: (id) => root.querySelector(`.ytv-shell-pane[data-pane="${id}"]`),
  };
}

function mountShell() {
  if (document.getElementById('ytv-shell')) return;
  if (!document.body) return;
  const root = document.createElement('div');
  root.id = 'ytv-shell';
  root.className = 'ytv-shell ytv-shell-collapsed';
  root.innerHTML = `
    <button class="ytv-shell-launcher" id="ytv-shell-launcher" title="YTubViral" aria-label="YTubViral">
      <span class="ytv-shell-launcher-txt">YTubViral</span>
    </button>
    <div class="ytv-shell-panel" role="dialog" aria-label="YTubViral">
      <div class="ytv-shell-head">
        <span class="ytv-shell-logo">YTubViral</span>
        <button class="ytv-shell-btn" id="ytv-shell-close" aria-label="${t('Cerrar', 'Close')}">✕</button>
      </div>
      <div class="ytv-shell-tabs" id="ytv-shell-tabs"></div>
      <div class="ytv-shell-body" id="ytv-shell-body">
        <div class="ytv-shell-pane" data-pane="page"></div>
        <div class="ytv-shell-pane" data-pane="channel"></div>
        <div class="ytv-shell-pane" data-pane="ideas"></div>
        <div class="ytv-shell-pane" data-pane="coach"></div>
      </div>
      <div class="ytv-shell-foot" id="ytv-shell-foot"></div>
    </div>`;
  document.body.appendChild(root);

  const tabsEl = root.querySelector('#ytv-shell-tabs');
  SHELL_TABS.forEach((tb) => {
    const b = document.createElement('button');
    b.className = 'ytv-shell-tab';
    b.dataset.tab = tb.id;
    b.textContent = t(tb.es, tb.en);
    b.addEventListener('click', () => setShellTab(tb.id));
    tabsEl.appendChild(b);
  });
  root.querySelector('#ytv-shell-launcher').addEventListener('click', toggleShell);
  root.querySelector('#ytv-shell-close').addEventListener('click', closeShell);

  shellState.mounted = true;

  chrome.storage.local.get(['ytv_shell_open', 'ytv_shell_tab'], (s) => {
    if (chrome.runtime.lastError || shellState.open) return; // already opened (e.g. by a message) — don't clobber
    shellState.tab = SHELL_TABS.some((x) => x.id === s.ytv_shell_tab) ? s.ytv_shell_tab : 'page';
    highlightShellTab();
    if (s.ytv_shell_open) openShell();
  });
}

function toggleShell() { shellState.open ? closeShell() : openShell(); }

function openShell(tab) {
  const els = shellEls(); if (!els) return;
  shellState.open = true;
  els.root.classList.remove('ytv-shell-collapsed');
  chrome.storage.local.set({ ytv_shell_open: true });
  if (tab && SHELL_TABS.some((x) => x.id === tab)) shellState.tab = tab;
  highlightShellTab();
  renderShellTab();
  refreshShellFoot();
}

function closeShell() {
  const els = shellEls(); if (!els) return;
  shellState.open = false;
  els.root.classList.add('ytv-shell-collapsed');
  chrome.storage.local.set({ ytv_shell_open: false });
}

function setShellTab(id) {
  shellState.tab = id;
  chrome.storage.local.set({ ytv_shell_tab: id });
  highlightShellTab();
  renderShellTab(); // lazy — a tab already rendered keeps its content (and results)
}

function highlightShellTab() {
  const els = shellEls(); if (!els) return;
  els.tabs.querySelectorAll('.ytv-shell-tab').forEach((b) =>
    b.classList.toggle('ytv-shell-tab-active', b.dataset.tab === shellState.tab));
}

// Called from onPageChange on SPA navigation. Only the page tab is page-specific;
// "Tu canal" / "Ideas" keep whatever they already rendered.
function refreshShell() {
  if (!shellState.mounted) return;
  if (shellState.open) { renderShellTab(); refreshShellFoot(); }
}

async function renderShellTab() {
  const els = shellEls(); if (!els || !shellState.open) return;

  els.body.querySelectorAll('.ytv-shell-pane').forEach((p) => {
    p.style.display = p.dataset.pane === shellState.tab ? 'flex' : 'none';
  });
  const pane = els.pane(shellState.tab);
  if (!pane) return;

  if (shellState.tab === 'page') {
    const key = location.hostname + location.pathname + location.search;
    if (shellRendered.page !== key) {
      shellRendered.page = key;
      renderShellPageTab(pane);
    } else maybeMountScorecardOffer(pane, scorecardDisplays.get(pane)?.data);
  } else if (shellState.tab === 'channel') {
    if (!shellRendered.channel) renderShellChannelTab(pane); // sets the flag on success
  } else if (shellState.tab === 'ideas') {
    renderShellIdeasTab(pane); // each foreground intent performs a native read
  } else if (shellState.tab === 'coach') {
    if (!shellRendered.coach) renderShellCoachTab(pane);
  }
}

function shellLoggedOutCta(reasonEs, reasonEn) {
  return `<div class="ytv-shell-cta">
    <p>${reasonEs ? t(reasonEs, reasonEn) : t('Crea una cuenta gratis para desbloquear la IA, tu canal y el histórico.', 'Create a free account to unlock AI, your channel and history.')}</p>
    <a href="${webHref(`https://ytubviral.com/signup?utm_source=extension&utm_medium=shell`)}" target="_blank" class="ytv-btn ytv-btn-red ytv-btn-sm">${t('Crear cuenta gratis →', 'Create free account →')}</a>
  </div>`;
}

async function refreshShellFoot() {
  const els = shellEls(); if (!els) return;
  const revision = scorecardViewRevision;
  const user = await sendMsg({ type: 'GET_USER', reviewPrompt: shellState.open }).catch(() => null);
  if (!els.foot.isConnected || revision !== scorecardViewRevision) return;
  if (user) {
    if (els.foot.querySelector('[data-ytv-review-prompt]')) return;
    els.foot.replaceChildren();
    if (user.reviewPrompt === true && shellState.open && typeof extensionReviewPrompt !== 'undefined') {
      extensionReviewPrompt.mount(els.foot, uiLanguage);
      els.foot.style.display = '';
    } else {
      els.foot.style.display = 'none';
    }
    return;
  }
  els.foot.style.display = '';
  els.foot.innerHTML = `<a href="${webHref(`https://ytubviral.com/signup?utm_source=extension&utm_medium=shellfoot`)}" target="_blank">${t('Crear cuenta gratis — IA + tu canal + histórico', 'Create free account — AI + your channel + history')} →</a>`;
}

// ── "Esta página" tab ─────────────────────────────────────────────
// Re-render gating (page changed vs cached) is handled by renderShellTab().
async function renderShellPageTab(body) {
  if (location.hostname === 'studio.youtube.com') {
    body.innerHTML = `<div class="ytv-shell-note">${t('El análisis SEO en vivo aparece junto al título del vídeo mientras lo editas.', 'Live SEO analysis appears next to the video title while you edit it.')}</div>`;
    return;
  }

  const type = getPageType();
  if (type === 'video' || type === 'shorts') return renderShellScorecard(body);
  if (type === 'search') {
    const q = getSearchQuery();
    if (!q) { body.innerHTML = `<div class="ytv-shell-note">${t('Escribe una búsqueda para ver el análisis de la keyword.', 'Type a search to see keyword analysis.')}</div>`; return; }
    body.innerHTML = `<div class="ytv-section-label">${escapeHtml(q)}</div><div id="ytv-shell-kw"></div>`;
    return runKeywords(body.querySelector('#ytv-shell-kw'), q, ()=>getPageType()==='search'&&getSearchQuery()===q);
  }
  if (type === 'channel') {
    body.innerHTML = `<button class="ytv-btn ytv-btn-red ytv-btn-full" id="ytv-shell-analyze-ch">📊 ${t('Analizar este canal', 'Analyze this channel')}</button><div id="ytv-shell-ch"></div>`;
    body.querySelector('#ytv-shell-analyze-ch').addEventListener('click', () => {
      runCompetitor(body.querySelector('#ytv-shell-ch'), window.location.href);
    });
    return;
  }
  body.innerHTML = `<div class="ytv-shell-note">${t('Abre un vídeo, una búsqueda o un canal para ver el análisis aquí. Mientras, echa un vistazo a la pestaña Ideas.', 'Open a video, a search or a channel to see analysis here. Meanwhile, check the Ideas tab.')}</div>`;
}

const scorecardDisplays = new Map(), scorecardViewReceipts = new WeakMap(), scorecardViewSlots = new WeakMap(), scorecardViewErrors = new WeakMap();
let scorecardViewRevision = 0;
function retireScorecardViews() {
 scorecardViewRevision++;for(const own of [...scorecardDisplays.values()])own.retire();
}
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&Object.hasOwn(changes,'ytv_token')){
  retireScorecardViews();
  shellEls()?.foot?.querySelector('[data-ytv-review-prompt]')?.remove();
 }
});
document.addEventListener('yt-navigate-finish',retireScorecardViews);
async function readScorecardView(videoId,owner,extraCheck=()=>true) {
 scorecardDisplays.get(owner)?.retire();
 const own={owner,videoId,href:location.href,revision:scorecardViewRevision,slot:{},deadline:performance.now()+60000,mounts:[],observers:[],retired:false};
 scorecardViewSlots.set(owner,own.slot);scorecardViewErrors.delete(owner);scorecardDisplays.set(owner,own);
 let rejectWait,data,timer;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>owner.isConnected&&location.href===own.href&&scorecardViewRevision===own.revision&&scorecardViewSlots.get(owner)===own.slot&&extraCheck();
 own.retire=()=>{if(!own.retired){own.retired=true;rejectWait(Error('No se pudo confirmar el análisis del vídeo.'));}clearTimeout(timer);for(const observer of own.observers)observer.disconnect();for(const node of own.mounts)if(node.isConnected&&owner.contains(node))node.remove();if(scorecardDisplays.get(owner)===own)scorecardDisplays.delete(owner);};
 own.check=()=>{if(own.retired||!own.scope()||performance.now()>=own.deadline||data&&data.expiresAt<=Date.now()){own.retire();throw Error('No se pudo confirmar el análisis del vídeo.');}};
 timer=setTimeout(own.retire,60000);
 try{
  own.check();own.message=sendMsg({type:'SCORECARD',videoId});data=await Promise.race([own.message,stopped]);own.check();
  if(!data||data.videoId!==videoId||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||!Array.isArray(data.checks)||data.checks.length!==16||!Array.isArray(data.tags)||data.dataQuality?.source!=='youtube-scorecard-response'||data.dataQuality.freshness!=='unconfirmed'||!['public','authenticated'].includes(data.mode)||typeof data.isPro!=='boolean')throw Error('No se pudo confirmar el análisis del vídeo.');
  const result=Object.freeze({...data,tags:Object.freeze([...data.tags]),checks:Object.freeze(data.checks.map(c=>Object.freeze({...c}))),dataQuality:Object.freeze({...data.dataQuality}),velocityInterval:data.velocityInterval?Object.freeze({...data.velocityInterval}):null});
  own.data=result;scorecardViewReceipts.set(result,own);clearTimeout(timer);timer=setTimeout(own.retire,Math.max(1,Math.min(data.expiresAt-Date.now(),own.deadline-performance.now())));own.check();return result;
 }catch(e){scorecardViewErrors.set(owner,own);own.retire();throw e;}
}
function scorecardViewCurrent(data) {const own=data&&scorecardViewReceipts.get(data);if(!own||own.data!==data)return false;try{own.check();return true;}catch{return false;}}
function mountScorecardView(data,owner,nodes) {const own=scorecardViewReceipts.get(data);if(!own||own.owner!==owner||!scorecardViewCurrent(data))throw Error('No se pudo confirmar el análisis del vídeo.');for(const node of nodes)if(node&&node.isConnected&&owner.contains(node))own.mounts.push(node);}
function scorecardFailureCurrent(owner) {return scorecardViewErrors.get(owner)?.scope()===true;}
function retireScorecardOwner(owner) {scorecardDisplays.get(owner)?.retire();}
function observeScorecardScope(data,target) {
 const own=scorecardViewReceipts.get(data);if(!own||!scorecardViewCurrent(data))return;
 const observer=new MutationObserver(()=>{scorecardViewCurrent(data);});
 observer.observe(target,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
 own.observers.push(observer);
}
function scorecardOutlierTooltip() {return t('Ratio frente a la media total del canal; no mide percentiles.','Ratio against the lifetime channel average; not a measured percentile.');}
function scorecardQualityNote() {return t('SEO heurístico · actualidad de los datos sin confirmar','Heuristic SEO · data freshness unconfirmed');}
async function renderStudioScorecardSnapshot(videoId,panel,bodyEl,serpEl) {
 const signature=()=>JSON.stringify([getStudioTitle(),getStudioDescription(),getStudioTags()]);
 const initial=signature();
 try{
  const data=await readScorecardView(videoId,panel,()=>getStudioVideoId()===videoId&&signature()===initial);
  if(!scorecardViewCurrent(data))return;
  bodyEl.innerHTML=`<div class="ytv-studio-scorecard-snapshot">${renderStudioScore(data.score,data.checks,data.title.length)}<div class="ytv-hint">${scorecardQualityNote()}</div></div>`;
  serpEl.innerHTML=renderSerpPreview(videoId,getStudioTitle()||data.title,data.channelTitle,data.views,data.ageDays);
  mountScorecardView(data,panel,[bodyEl.querySelector('.ytv-studio-scorecard-snapshot'),serpEl.querySelector('.ytv-serp')]);
 }catch(e){if(scorecardFailureCurrent(panel))bodyEl.innerHTML=renderError(e.message);}
}
async function renderStudioScorecardBadge(vid,badge,cell,row) {
 const currentRow=()=>cell.contains(badge)&&row.querySelector(SELECTORS.studio.videoRowTitle)?.href.match(/\/video\/([a-zA-Z0-9_-]{11})/)?.[1]===vid;
 try{
  const data=await readScorecardView(vid,badge,currentRow);if(!scorecardViewCurrent(data))return;
  const color=data.score===null?'#777':scoreColor(data.score);
  const outlier=data.outlierMultiplier>=2?`<span class="ytv-outlier-mini ${data.outlierMultiplier>=5?'ytv-outlier-green':'ytv-outlier-yellow'}" title="${escapeHtml(scorecardOutlierTooltip())}">×${data.outlierMultiplier}</span>`:'';
  badge.innerHTML=`<span class="ytv-studio-score" style="border-color:${color};color:${color}" role="button" tabindex="0" title="${escapeHtml(scorecardQualityNote())}">${data.score===null?'—':data.score}</span>${outlier}`;
  mountScorecardView(data,badge,[...badge.children]);observeScorecardScope(data,row);
  badge.querySelector('.ytv-studio-score').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.open(webHref(`https://ytubviral.com/optimize?v=${vid}&utm_source=extension&utm_medium=studio`),'_blank');});
 }catch{if(scorecardFailureCurrent(badge))badge.innerHTML='<span class="ytv-studio-score" style="border-color:#555;color:#777">?</span>';}
}

async function renderShellScorecard(body) {
  const isShorts = getPageType() === 'shorts';
  const videoId = isShorts ? getShortsVideoId() : getVideoId();
  if (!videoId) { body.innerHTML = `<div class="ytv-shell-note">${t('No se pudo leer el vídeo.', "Couldn't read this video.")}</div>`; return; }

  body.innerHTML = renderLoading(t('Analizando vídeo...', 'Analyzing video...'));
  let d;
  try {
    d = await readScorecardView(videoId,body,()=>getPageType()===(isShorts?'shorts':'video')&&(isShorts?getShortsVideoId():getVideoId())===videoId);
  } catch (e) {
    if(scorecardFailureCurrent(body))body.innerHTML=renderError(e.message);
    return;
  }

  if(!scorecardViewCurrent(d))return;
  const loggedIn=d.mode==='authenticated';
  body.innerHTML = `
    <div class="ytv-scorecard ytv-shell-scorecard">
      <div class="ytv-sc-pill ytv-sc-pill-static"><div class="ytv-sc-pill-logo">YTV</div>${renderScorecard(d)}</div>
      <div class="ytv-sc-detail" style="display:block">${renderScorecardExpanded(d)}</div>
    </div>
    ${loggedIn ? '' : shellLoggedOutCta()}
  `;
  mountScorecardView(d,body,[body.querySelector('.ytv-shell-scorecard')]);
  observeScorecardScope(d,document.body);
  wireShellScorecard(body, d, videoId, loggedIn);
  maybeMountScorecardOffer(body, d);
  if (typeof extensionGuide !== 'undefined' && d.score != null) {
    extensionGuide.score(body.querySelector('.ytv-shell-scorecard'), () => scorecardViewCurrent(d) && shellState.open && shellState.tab === 'page');
  }
}

function maybeMountScorecardOffer(body, data) {
  if (typeof extensionValueOffer === 'undefined' || !scorecardViewCurrent(data)) return;
  const wins = body.querySelector('.ytv-shell-scorecard')?.querySelector('.ytv-wins-section');
  const isVisible = () => !document.hidden && shellState.open && shellState.tab === 'page' && scorecardViewCurrent(data)
    && !wins?.closest('.ytv-sc-tabpanel-hidden');
  void extensionValueOffer.mount(wins, data, uiLanguage, isVisible, sendMsg);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden || !shellState.open || shellState.tab !== 'page') return;
  const pane = shellEls()?.pane('page');
  if (pane) maybeMountScorecardOffer(pane, scorecardDisplays.get(pane)?.data);
});

// Extracted from the old injectVideoPanel pill-click handler — wires the expanded scorecard.
function wireShellScorecard(root, scorecardData, videoId, loggedIn) {
  const detail = root.querySelector('.ytv-sc-detail');
  if (!detail) return;

  // P7 — pestañas internas de la vista expandida (Resumen/Tags y hora/Comentarios).
  detail.querySelectorAll('.ytv-sc-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.dataset.sctab;
      detail.querySelectorAll('.ytv-sc-tab').forEach((b) => b.classList.toggle('ytv-sc-tab-active', b === tabBtn));
      detail.querySelectorAll('.ytv-sc-tabpanel').forEach((p) => { p.classList.toggle('ytv-sc-tabpanel-hidden', p.dataset.scpanel !== target); });
      if (target === 'resumen') maybeMountScorecardOffer(root, scorecardData);
    });
  });

  detail.querySelectorAll('.ytv-tag[data-kw]').forEach((tag) => {
    tag.addEventListener('click', (e) => {
      e.stopPropagation();
      window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(tag.dataset.kw)}`, '_blank');
    });
  });

  const copyTagsBtn = detail.querySelector('.ytv-copy-tags-btn');
  if (copyTagsBtn && scorecardData?.tags?.length) {
    copyTagsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(scorecardData.tags.join(', ')).then(() => {
        copyTagsBtn.textContent = '✓ ' + t('Copiado', 'Copied');
        setTimeout(() => { copyTagsBtn.innerHTML = `📋 ${t('Copiar todo', 'Copy all')}`; }, 2000);
      });
    });
  }

  const bestTimeArea = detail.querySelector('#ytv-sc-besttime-area');
  if (bestTimeArea) {
    void loadBestTimeView(bestTimeArea,false,()=>scorecardViewCurrent(scorecardData));
  }

  const actionResults = detail.querySelector('#ytv-sc-action-results');
  const btnComp = detail.querySelector('#ytv-sc-btn-competitor');
  const btnTitles = detail.querySelector('#ytv-sc-btn-titles');
  if (btnComp) {
    btnComp.addEventListener('click', async (e) => {
      e.stopPropagation();
      const { channelUrl } = getVideoInfo();
      const selection = channelUrl || window.location.href;
      await runCompetitor(actionResults, selection, () => scorecardViewCurrent(scorecardData) && (getVideoInfo().channelUrl || window.location.href) === selection);
    });
  }
  if (btnTitles) {
    btnTitles.addEventListener('click', async (e) => {
      e.stopPropagation();
      const { title } = getVideoInfo();
      await runGenerate(actionResults, title);
    });
  }

  const btnComments = detail.querySelector('#ytv-sc-btn-comments');
  const commentsArea = detail.querySelector('#ytv-sc-comments-area');
  if (btnComments && commentsArea) {
    btnComments.addEventListener('click', async (e) => {
      e.stopPropagation();
      btnComments.style.display = 'none';
      await loadComments(commentsArea, videoId);
    });
  }
}

// Channel statistics are private to an original document/account/view.
const channelStatsDisplays=new Map(),channelStatsReceipts=new WeakMap();let channelStatsRevision=0;
function channelStatsViewCurrent(data,owner){const own=data&&channelStatsReceipts.get(data);if(!own||owner&&own.owner!==owner||!own.closed)return false;try{own.check();return true;}catch{return false;}}
function retireChannelStatsDisplay(){channelStatsRevision++;for(const own of channelStatsDisplays.values())own.retire();shellRendered.channel=false;}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang')))retireChannelStatsDisplay();});
document.addEventListener('yt-navigate-finish',()=>{for(const own of channelStatsDisplays.values())if(!own.scope())own.retire();});
function freezeChannelStats(value){if(value&&typeof value==='object'){for(const x of Object.values(value))freezeChannelStats(x);Object.freeze(value);}return value;}
function paintChannelStatsForView(owner,data,html,append=false){const own=data&&channelStatsReceipts.get(data);if(!channelStatsViewCurrent(data,owner)||typeof html!=='string')return false;const previous=new Set(owner.children);if(append)owner.insertAdjacentHTML('beforeend',html);else owner.innerHTML=html;const added=Array.from(owner.children).filter(n=>!previous.has(n));own.nodes=append?[...own.nodes.filter(n=>owner.contains(n)),...added]:added;own.painted=true;return true;}
function requestChannelStatsForDisplay(owner,surface='channel',coherent=()=>true){
 if(!owner?.isConnected||surface!=='channel')return Promise.reject(Error('channel_stats_unconfirmed'));
 const previous=channelStatsDisplays.get(owner),language=_lang;
 if(previous&&!previous.retired&&!previous.closed&&previous.surface===surface&&previous.scope())return previous.wait;previous?.retire();
 const own={owner,surface,language,viewRef:crypto.randomUUID(),href:location.href,revision:channelStatsRevision,startedAt:Date.now(),deadline:performance.now()+30000,expiresAt:Date.now()+30000,closed:false,retired:false,nodes:[],painted:false};channelStatsDisplays.set(owner,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>channelStatsDisplays.get(owner)===own&&owner.isConnected&&own.revision===channelStatsRevision&&location.href===own.href&&_lang===language&&coherent();
 own.retire=()=>{if(!own.retired){own.retired=true;shellRendered.channel=false;dailyIdeasDisplays.get(owner)?.retire();void sendMsg({type:'CHANNEL_STATS_RETIRE',viewRef:own.viewRef}).catch(()=>{});clearTimeout(own.timer);own.observer?.disconnect();for(const node of own.nodes)node.remove();if(channelStatsDisplays.get(owner)===own)channelStatsDisplays.delete(owner);rejectWait(Error('channel_stats_unconfirmed'));}};
 own.check=()=>{if(own.retired||!own.scope()||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt){own.retire();throw Error('channel_stats_unconfirmed');}};
 own.timer=setTimeout(own.retire,Math.max(1,Math.min(30000,own.expiresAt-Date.now())));own.observer=new MutationObserver(()=>{if(!own.scope()||own.painted&&own.nodes.some(n=>!owner.contains(n)))own.retire();});own.observer.observe(document.body,{childList:true,subtree:true,attributes:true});
 own.wait=(async()=>{try{own.check();const data=await Promise.race([sendMsg({type:'CHANNEL_STATS',viewRef:own.viewRef,surface,lang:language}),stopped]);own.check();if(!data||data.error||!['available','not-connected'].includes(data.outcome)||data.viewRef!==own.viewRef||typeof data.readRef!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.readRef)||data.surface!==surface||data.language!==language||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.startedAt+30000)throw Error(data?.error==='not_logged_in'?'not_logged_in':'channel_stats_unconfirmed');own.expiresAt=Math.min(own.expiresAt,data.expiresAt);const result=freezeChannelStats(data);own.check();const ack=await Promise.race([sendMsg({type:'CHANNEL_STATS_ACK',readRef:data.readRef,viewRef:own.viewRef,surface}),stopped]);own.check();if(!ack||ack.closed!==true||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef||ack.surface!==surface)throw Error('channel_stats_unconfirmed');own.closed=true;channelStatsReceipts.set(result,own);clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),own.expiresAt-Date.now())));return result;}catch(e){own.retire();throw e;}})();return own.wait;
}
const channelStatsRenderAttempts=new WeakMap();

// Stored daily batches are private to an original document/account/day/view.
const dailyIdeasDisplays=new Map(),dailyIdeasReceipts=new WeakMap();let dailyIdeasRevision=0;
function dailyIdeasViewCurrent(data,owner){const own=data&&dailyIdeasReceipts.get(data);if(!own||owner&&own.owner!==owner||!own.closed)return false;try{own.check();return true;}catch{return false;}}
function retireDailyIdeasDisplay(){dailyIdeasRevision++;for(const own of dailyIdeasDisplays.values())own.retire();shellRendered.ideas=false;}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang')))retireDailyIdeasDisplay();});
document.addEventListener('yt-navigate-finish',()=>{for(const own of dailyIdeasDisplays.values())if(!own.scope())own.retire();});
function freezeDailyIdeas(value){if(value&&typeof value==='object'){for(const x of Object.values(value))freezeDailyIdeas(x);Object.freeze(value);}return value;}
function paintDailyIdeasForView(owner,data,html,append=false){const own=data&&dailyIdeasReceipts.get(data);if(!dailyIdeasViewCurrent(data,owner)||typeof html!=='string')return false;const previous=new Set(owner.children);if(append)owner.insertAdjacentHTML('beforeend',html);else owner.innerHTML=html;const added=Array.from(owner.children).filter(n=>!previous.has(n));own.nodes=append?[...own.nodes.filter(n=>owner.contains(n)),...added]:added;own.painted=true;
 if (typeof extensionValueOffer !== 'undefined' && data.ideas?.length) {
   const visible = () => !document.hidden && shellState.open && shellState.tab === own.surface && dailyIdeasViewCurrent(data, owner);
   owner.querySelectorAll('.ytv-idea-item, .ytv-cs-idea-item').forEach((item, index) => {
     const idea = data.ideas[index];
     if (!idea) return;
     extensionValueOffer.planAction(item, t(idea.title_es, idea.title_en), t(idea.idea_es, idea.idea_en),
       uiLanguage, visible, sendMsg, prompt => {
         setShellTab('coach');
         const input = shellEls()?.pane('coach')?.querySelector('#ytv-coach-text');
         if (input && !input.disabled) {
           input.value = prompt;
           input.focus();
         }
       });
   });
   // In the full ideas view reserve the shared impression for the requested example.
   if (own.surface === 'ideas') return true;
   void extensionValueOffer.mount(owner, data, uiLanguage, visible, sendMsg, 'daily_ideas')
     .then(card => { if (card) own.offer = card; });
 }
 return true;
}
function requestDailyIdeasForDisplay(owner,surface='ideas',coherent=()=>true){
 if(!owner?.isConnected||!['ideas','channel'].includes(surface))return Promise.reject(Error('daily_ideas_unconfirmed'));
 const previous=dailyIdeasDisplays.get(owner),day=new Date(Date.now()).toISOString().slice(0,10),language=_lang;
 if(previous&&!previous.retired&&!previous.closed&&previous.surface===surface&&previous.scope())return previous.wait;previous?.retire();
 const own={owner,surface,day,language,viewRef:crypto.randomUUID(),href:location.href,revision:dailyIdeasRevision,startedAt:Date.now(),deadline:performance.now()+30000,expiresAt:Math.min(Date.now()+30000,Date.parse(day+'T00:00:00Z')+86400000),closed:false,retired:false,nodes:[],painted:false};dailyIdeasDisplays.set(owner,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>dailyIdeasDisplays.get(owner)===own&&owner.isConnected&&own.revision===dailyIdeasRevision&&location.href===own.href&&_lang===language&&coherent();
 own.retire=()=>{if(!own.retired){own.retired=true;void sendMsg({type:'DAILY_IDEAS_RETIRE',viewRef:own.viewRef}).catch(()=>{});clearTimeout(own.timer);own.observer?.disconnect();own.offer?.remove();for(const node of own.nodes)node.remove();if(dailyIdeasDisplays.get(owner)===own)dailyIdeasDisplays.delete(owner);rejectWait(Error('daily_ideas_unconfirmed'));}};
 own.check=()=>{if(own.retired||!own.scope()||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt||new Date(Date.now()).toISOString().slice(0,10)!==day){own.retire();throw Error('daily_ideas_unconfirmed');}};
 own.timer=setTimeout(own.retire,Math.max(1,Math.min(30000,own.expiresAt-Date.now())));own.observer=new MutationObserver(()=>{if(!own.scope()||own.painted&&own.nodes.some(n=>!owner.contains(n)))own.retire();});own.observer.observe(document.body,{childList:true,subtree:true,attributes:true});
 own.wait=(async()=>{try{own.check();const data=await Promise.race([sendMsg({type:'DAILY_IDEAS',viewRef:own.viewRef,surface,lang:language,day}),stopped]);own.check();if(!data||data.error||data.viewRef!==own.viewRef||!data.readRef||data.surface!==surface||data.language!==language||data.requestedDate!==day||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.startedAt+30000)throw Error(data?.error==='not_logged_in'?'not_logged_in':'daily_ideas_unconfirmed');own.expiresAt=Math.min(own.expiresAt,data.expiresAt);const result=freezeDailyIdeas(data);own.check();const ack=await Promise.race([sendMsg({type:'DAILY_IDEAS_ACK',readRef:data.readRef,viewRef:own.viewRef,surface}),stopped]);own.check();if(!ack||ack.closed!==true||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef||ack.surface!==surface)throw Error('daily_ideas_unconfirmed');own.closed=true;dailyIdeasReceipts.set(result,own);clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),own.expiresAt-Date.now())));return result;}catch(e){own.retire();throw e;}})();return own.wait;
}
function renderDailyIdeasMeta(data){if(!dailyIdeasViewCurrent(data))return '';return '<div class="ytv-hint">'+t('Lote guardado','Stored batch')+' '+escapeHtml(data.date||data.requestedDate)+' UTC · '+t('Actualidad sin confirmar','Freshness unconfirmed')+'</div>';}

// ── "Tu canal" tab ───────────────────────────────────────────────
async function renderShellChannelTab(body) {
  const attempt={},language=_lang,href=location.href;channelStatsRenderAttempts.set(body,attempt);
  body.innerHTML=renderLoading(t('Cargando stats...','Loading stats...'));
  let data;
  try { data=await requestChannelStatsForDisplay(body,'channel',()=>shellState.open&&shellState.tab==='channel'); }
  catch(e){if(channelStatsRenderAttempts.get(body)===attempt&&body.isConnected&&shellState.open&&shellState.tab==='channel'&&_lang===language&&location.href===href)body.innerHTML=e.message==='not_logged_in'?shellLoggedOutCta():renderError(t('No se pudieron confirmar las estadísticas.','Channel statistics could not be confirmed.'));return;}
  if(!channelStatsViewCurrent(data,body)||channelStatsRenderAttempts.get(body)!==attempt)return;
  const html=data.outcome==='not-connected'?'<div class="ytv-shell-cta"><p>'+t('Conecta tu canal de YouTube para ver tus estadísticas guardadas.','Connect your YouTube channel to see your stored statistics.')+'</p><a href="' + webHref('https://ytubviral.com/dashboard?utm_source=extension&utm_medium=shell') + '" target="_blank" class="ytv-btn ytv-btn-red ytv-btn-sm">'+t('Conectar canal →','Connect channel →')+'</a></div>':renderChannelStatsWidget(data);
  if(!paintChannelStatsForView(body,data,html))return;shellRendered.channel=true;
  if(data.outcome==='available')requestDailyIdeasForDisplay(body,'channel',()=>channelStatsViewCurrent(data,body)).then(ideas=>{if(ideas?.ideas?.length&&channelStatsViewCurrent(data,body))paintDailyIdeasForView(body,ideas,renderDailyIdeasMeta(ideas)+renderDailyIdeasMini(ideas),true);}).catch(()=>{});
}

// ── "Ideas" tab ──────────────────────────────────────────────────
function mountDailyIdeasQuota(owner, data) {
  if (!data.extensionQuota || typeof extensionUpgradeCard === 'undefined' || !dailyIdeasViewCurrent(data, owner)) return;
  const card = extensionUpgradeCard.mount(owner,data.extensionQuota,'daily-ideas',uiLanguage,sendMsg);
  if (card) dailyIdeasReceipts.get(data).nodes.push(card);
}

async function renderShellIdeasTab(body) {
  body.innerHTML = renderLoading(t('Cargando ideas...', 'Loading ideas...'));

  let data;
  try {
    data = await requestDailyIdeasForDisplay(body,'ideas',()=>shellState.open&&shellState.tab==='ideas');
  } catch (error) {
    if(body.isConnected)body.innerHTML=error.message==='not_logged_in'?shellLoggedOutCta():renderError(t('No se pudieron confirmar tus ideas.','Your ideas could not be confirmed.'));
    return;
  }

  if(!dailyIdeasViewCurrent(data,body))return;

  if (!data || !data.ideas || !data.ideas.length) {
    // channelConnected === false → really needs to connect. Otherwise (connected,
    // or unknown) today's batch just isn't generated yet — don't tell them to connect.
    const emptyHtml = data && data.channelConnected === false
      ? `<div class="ytv-shell-cta">
          <p>${t('Conecta tu canal en YTubViral y cada mañana tendrás aquí 5 ideas de vídeo personalizadas.', 'Connect your channel on YTubViral and every morning you\'ll get 5 personalized video ideas here.')}</p>
          <a href="${webHref(`https://ytubviral.com/dashboard?utm_source=extension&utm_medium=shellideas`)}" target="_blank" class="ytv-btn ytv-btn-red ytv-btn-sm">${t('Conectar canal →', 'Connect channel →')}</a>
        </div>`
      : `<div class="ytv-shell-cta">
          <p>${t('Tus ideas de hoy aún no están listas — se generan cada mañana (~06:00 UTC). Vuelve más tarde.', "Today's ideas aren't ready yet — they're generated every morning (~06:00 UTC). Check back later.")}</p>
          <a href="${webHref(`https://ytubviral.com/generate?utm_source=extension&utm_medium=shellideas`)}" target="_blank" class="ytv-btn ytv-btn-red ytv-btn-sm">${t('Ir al generador →', 'Open the generator →')}</a>
        </div>`;
    paintDailyIdeasForView(body,data,data.extensionQuota?.blocked ? '' : emptyHtml);
    mountDailyIdeasQuota(body,data);
    return; // a later foreground intent performs a new read
  }
  shellRendered.ideas = true;
  const ideas = data.ideas.slice(0, 5);
  const html = renderDailyIdeasMeta(data)+`<div class="ytv-ideas-body" style="max-height:none">${ideas.map((idea) => {
    const title = t(idea.title_es, idea.title_en) || '';
    const desc = t(idea.idea_es, idea.idea_en) || '';
    const topic = encodeURIComponent(title);
    return `<div class="ytv-idea-item">
      <p class="ytv-idea-title">${escapeHtml(title)}</p>
      <p class="ytv-idea-desc">${escapeHtml(desc)}</p>
      <a href="${webHref(`https://ytubviral.com/generate?topic=${topic}&utm_source=extension&utm_medium=ideas`)}" target="_blank">${t('Desarrollar →', 'Develop →')}</a>
    </div>`;
  }).join('')}</div>`;
  paintDailyIdeasForView(body,data,html);
  mountDailyIdeasQuota(body,data);
}

// ── "Coach" tab (P5 of the vidIQ teardown, 2026-09) ─────────────────────────────
// A Claude chat that knows what you're looking at — vidIQ's is generic GPT with only
// your own channel. Pro-only (same as the web Coach). Each conversation is bound
// to its private native view; page context is captured for each explicit send.

// Coach conversations are private to this document, account revision and view.
// Public identity/history/key objects never issue a receipt or close an attempt.
const coachViewDisplays=new Map(),coachViewReceipts=new WeakMap();let coachViewRevision=0;
function coachViewCurrent(data){const own=data&&coachViewReceipts.get(data);if(!own)return false;try{own.check();return own.closed&&own.data===data;}catch{return false;}}
function retireCoachDisplays(){coachViewRevision++;for(const own of coachViewDisplays.values())own.retire();}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang')))retireCoachDisplays();});
document.addEventListener('yt-navigate-finish',()=>{for(const own of coachViewDisplays.values())if(!own.scope())own.retire();});
for(const event of ['input','change'])document.addEventListener(event,()=>{for(const own of coachViewDisplays.values())if(!own.scope())own.retire();});
function paintCoachConversation(owner,data){const own=data&&coachViewReceipts.get(data);if(!coachViewCurrent(data)||own.owner!==owner)return false;owner.innerHTML=own.history.map(m=>coachBubble(m.role,m.content)).join('')+(data.outcome==='rejected'?'<div class="ytv-coach-notice">'+t(data.code==='pro_required'?'El Coach es Pro.':'Vas muy rápido — espera unos segundos.',data.code==='pro_required'?'Coach requires Pro.':'Too fast — wait a few seconds.')+'</div>':'');own.nodes.push(...owner.children);owner.scrollTop=owner.scrollHeight;return true;}
function coachForView(owner,msg,coherent=()=>true){
 const old=coachViewDisplays.get(owner),message=typeof msg.message==='string'?msg.message.trim().slice(0,2000):'',mode=msg.mode??'analyze',language=msg.lang??_lang,pageContext=typeof msg.pageContext==='string'?msg.pageContext.trim().slice(0,600):'';
 if(!message||!['create','analyze','optimize','research'].includes(mode)||!['en','es'].includes(language))return Promise.reject(Error('coach_input_changed'));
 const intent=JSON.stringify([message,mode,language,pageContext]);if(old&&!old.closed){if(old.intent===intent&&old.scope())return old.wait;return Promise.reject(Error('coach_unconfirmed'));}
 const retained=old&&!old.retired&&old.scope(),history=retained?old.history:Object.freeze([]),threadRef=retained?old.threadRef:crypto.randomUUID();old?.retire();
 const input=Object.freeze({message,context:Object.freeze(history.map(m=>Object.freeze({role:m.role,content:m.content.slice(0,2000)}))),mode,lang:language,pageContext}),own={owner,input,intent,history,threadRef,href:location.href,revision:coachViewRevision,viewRef:crypto.randomUUID(),startedAt:Date.now(),deadline:performance.now()+60000,retired:false,closed:false,data:null,nodes:[]};coachViewDisplays.set(owner,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>coachViewDisplays.get(owner)===own&&owner.isConnected&&location.href===own.href&&own.revision===coachViewRevision&&_lang===language&&coherent();
 own.retire=()=>{if(!own.retired){own.retired=true;void sendMsg({type:'COACH_RETIRE',threadRef:own.threadRef,viewRef:own.viewRef}).catch(()=>{});rejectWait(Error('coach_unconfirmed'));}clearTimeout(own.timer);own.observer?.disconnect();for(const n of own.nodes.splice(0))if(n.isConnected&&owner.contains(n))n.remove();};
 own.check=()=>{if(!own.scope()||performance.now()>=own.deadline||Date.now()<own.startedAt||own.data&&own.data.expiresAt<=Date.now())own.retire();if(own.retired)throw Error('coach_unconfirmed');};
 own.timer=setTimeout(own.retire,60000);own.observer=new MutationObserver(()=>{try{own.check();}catch{}});own.observer.observe(document.body,{childList:true,subtree:true});
 const producer=(async()=>{
  own.check();const data=await Promise.race([sendMsg({type:'COACH',...input,threadRef:own.threadRef,viewRef:own.viewRef}),stopped]);own.check();
  if(!data||data.viewRef!==own.viewRef||data.threadRef!==own.threadRef||data.mode!==mode||data.language!==language||typeof data.key!=='string'||!/^ext-[a-f0-9-]{36}$/.test(data.key)||typeof data.readRef!=='string'||!/^[a-f0-9-]{36}$/.test(data.readRef)||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.startedAt+60000||!['replied','rejected'].includes(data.outcome)||data.outcome==='replied'&&(typeof data.reply!=='string'||!data.reply.trim()||data.reply.length>64000)||data.outcome==='rejected'&&!['pro_required','throttled'].includes(data.code))throw Error('coach_unconfirmed');
  Object.freeze(data);own.data=data;own.check();const ack=await Promise.race([sendMsg({type:'COACH_ACK',key:data.key,readRef:data.readRef,viewRef:own.viewRef,threadRef:own.threadRef}),stopped]);own.check();if(!ack||ack.key!==data.key||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef||ack.threadRef!==own.threadRef||ack.closed!==true)throw Error('coach_unconfirmed');
  own.closed=true;if(data.outcome==='replied')own.history=Object.freeze([...history,Object.freeze({role:'user',content:message}),Object.freeze({role:'assistant',content:data.reply})].slice(-10));coachViewReceipts.set(data,own);clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),data.expiresAt-Date.now())));return data;
 })();own.wait=producer.catch(e=>{own.retire();throw e;});return own.wait;
}


function coachPageContext() {
  if (location.hostname === 'studio.youtube.com') return t('El creador está en YouTube Studio.', 'The creator is in YouTube Studio.');
  const type = getPageType();
  if (type === 'video' || type === 'shorts') {
    const { title, channelName } = getVideoInfo();
    return `${t('Vídeo', 'Video')}: "${title}"${channelName ? ` — ${t('canal', 'channel')} ${channelName}` : ''}`;
  }
  if (type === 'search') return `${t('Búsqueda en YouTube', 'YouTube search')}: "${getSearchQuery()}"`;
  if (type === 'channel') return `${t('Página de canal', 'Channel page')}: ${location.href}`;
  return '';
}

function coachBubble(role, text) {
  const cls = role === 'user' ? 'ytv-coach-msg ytv-coach-user' : 'ytv-coach-msg ytv-coach-ai';
  return `<div class="${cls}">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`;
}

async function renderShellCoachTab(body) {
  shellRendered.coach = true;
  body.innerHTML = '<div class="ytv-coach"><div class="ytv-coach-msgs" id="ytv-coach-msgs"></div><div class="ytv-coach-input"><textarea id="ytv-coach-text" rows="2" maxlength="2000" placeholder="'+t('Escribe tu pregunta...','Type your question...')+'"></textarea><button class="ytv-btn ytv-btn-red ytv-btn-sm" id="ytv-coach-send">'+t('Enviar','Send')+'</button></div><div class="ytv-coach-status" id="ytv-coach-status"></div></div>';
  const msgsEl=body.querySelector('#ytv-coach-msgs'),textEl=body.querySelector('#ytv-coach-text'),sendBtn=body.querySelector('#ytv-coach-send'),statusEl=body.querySelector('#ytv-coach-status');
  msgsEl.innerHTML='<div class="ytv-coach-hint">'+t('Pregúntame sobre este vídeo, tu canal o tu estrategia. El Coach requiere Pro.','Ask about this video, your channel or your strategy. Coach requires Pro.')+'</div>';
  let sending=false,uncertain=false;
  async function send(){
    if(sending||uncertain||!body.isConnected)return;const q=textEl.value.trim().slice(0,2000);if(!q)return;
    const language=_lang,pageContext=coachPageContext().trim().slice(0,600),href=location.href;let draft=q,settled=false;
    const current=()=>body.isConnected&&body.contains(msgsEl)&&body.contains(textEl)&&location.href===href&&_lang===language&&coachPageContext().trim().slice(0,600)===pageContext&&(settled||textEl.value.trim().slice(0,2000)===draft);
    sending=true;sendBtn.disabled=true;textEl.disabled=true;statusEl.textContent=t('Pensando…','Thinking…');
    try{const data=await coachForView(msgsEl,{message:q,mode:'analyze',lang:language,pageContext},current);if(!paintCoachConversation(msgsEl,data))return;statusEl.textContent='';settled=true;draft='';textEl.value='';}
    catch(e){uncertain=true;if(body.isConnected)statusEl.textContent=e.message==='not_logged_in'?t('Inicia sesión para usar el Coach.','Sign in to use Coach.'):t('Este envío no está confirmado. No se repetirá automáticamente.','This send is unconfirmed. It will not be repeated automatically.');}
    finally{sending=false;sendBtn.disabled=uncertain;textEl.disabled=uncertain;if(!uncertain&&textEl.isConnected)textEl.focus();}
  }
  sendBtn.addEventListener('click',send);textEl.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}});
}

// ============================================================
// Render helpers
// ============================================================

function renderLoading(text) {
  return `<div class="ytv-loading"><span class="ytv-spinner"></span>${escapeHtml(text)}</div>`;
}

function renderError(msg) {
  if(['generation_unconfirmed','generation_input_changed','generation_context_changed','generation_pending_limit','generation_discarded'].includes(msg)){
    return '<div class="ytv-error">'+t('Resultado sin confirmar. Este intento queda pendiente y no se repetirá automáticamente.','Result unconfirmed. This attempt remains pending and will not be repeated automatically.')+'</div>';
  }
  if (msg === 'not_logged_in') {
    return `<div class="ytv-error">${t('Inicia sesión en el icono de la extensión para usar YTubViral.', 'Sign in via the extension icon to use YTubViral.')}</div>`;
  }
  if (msg === 'rate_limited') {
    return `<div class="ytv-error">${t('Demasiadas consultas seguidas. Espera un momento.', 'Too many requests in a row. Hold on a moment.')}</div>`;
  }
  // Free monthly quota spent — THE conversion moment. Say what ran out and what they get.
  if (msg === 'quota_free') {
    return `<div class="ytv-error ytv-upsell">${t('Has gastado tus 10 generaciones gratis de este mes.', "You've used your 10 free generations this month.")}<br><a href="${webHref(`https://ytubviral.com/pricing?utm_source=extension&utm_medium=quota`)}" target="_blank" class="ytv-cta-link">${t('Ver planes →', 'See plans →')}</a></div>`;
  }
  // Pro quota spent — they already pay, never show them an upgrade CTA.
  if (msg === 'quota_pro') {
    return `<div class="ytv-error">${t('Has alcanzado las 200 generaciones de tu plan Pro este mes. Se renueva el día 1.', "You've hit your Pro plan's 200 generations this month. It resets on the 1st.")}</div>`;
  }
  if (msg === 'pro_required' || msg.includes('Pro')) {
    return `<div class="ytv-error ytv-upsell">🔒 ${t('Función Pro', 'Pro feature')}<br><a href="${webHref(`https://ytubviral.com/pricing?utm_source=extension&utm_medium=panel`)}" target="_blank" class="ytv-cta-link">${t('Ver planes →', 'See plans →')}</a></div>`;
  }
  return `<div class="ytv-error">⚠ ${t('No se pudo confirmar el resultado.', 'The result could not be confirmed.')}</div>`;
}

// ── Title patterns (P4 of the vidIQ teardown, 2026-09) ──────────────────────────
// Cheap, client-side aggregate over the channel's own top-video titles — no extra request.
function computeTitlePatterns(titles) {
  if (!titles || !titles.length) return null;
  const n = titles.length;
  const pct = (count) => Math.round((count / n) * 100);
  return {
    avgLen: Math.round(titles.reduce((s, tt) => s + tt.length, 0) / n),
    pctNumber: pct(titles.filter(tt => /\d/.test(tt)).length),
    pctHook: pct(titles.filter(tt => /\?|^\s*(cómo|como|qué|por qué|how|why|what)\b/i.test(tt)).length),
    pctBrackets: pct(titles.filter(tt => /[[(].+[\])]/.test(tt)).length),
  };
}

function renderTitlePatterns(topVideos) {
  const titles = (topVideos || []).map(v => v.title).filter(Boolean);
  const p = computeTitlePatterns(titles);
  if (!p) return '';
  return `
    <div class="ytv-section-label">${t('Patrones de título (sus vídeos top)', "Title patterns (their top videos)")}</div>
    <div class="ytv-grid4">
      <div class="ytv-stat"><b>${p.avgLen}</b><span>${t('Long. media', 'Avg length')}</span></div>
      <div class="ytv-stat"><b>${p.pctNumber}%</b><span>${t('Con número', 'With number')}</span></div>
      <div class="ytv-stat"><b>${p.pctHook}%</b><span>${t('Gancho/pregunta', 'Hook/question')}</span></div>
      <div class="ytv-stat"><b>${p.pctBrackets}%</b><span>${t('Paréntesis', 'Brackets')}</span></div>
    </div>
  `;
}

// P8 — "outliers browser" de canal: el mismo listado de top vídeos que ya pintábamos
// (P4) gana un badge ×N cuando un vídeo destaca sobre la media de esta misma muestra
// (avgViews, que el endpoint de competidores ya calculaba y nunca llegaba al cliente).
// Cero peticiones nuevas — es la versión barata del "explorador de outliers" del plan.
function renderTopVideos(topVideos, avgViews) {
  if (!topVideos || !topVideos.length) return '';
  const rows = topVideos.slice(0, 6).map(v => {
    const ageDays = v.publishedAt ? Math.max(0, Math.floor((Date.now() - new Date(v.publishedAt).getTime()) / 86_400_000)) : 0;
    const mult = avgViews > 0 ? Math.round((v.views / avgViews) * 10) / 10 : 0;
    // Texto explícito ("× media"), no solo "×N" — reportado como confuso con VPH
    // (13/09): en esta fila hay espacio de sobra, a diferencia del badge de Studio.
    const outlierHtml = mult >= 2
      ? ` <span class="ytv-outlier-mini ${mult >= 5 ? 'ytv-outlier-green' : 'ytv-outlier-yellow'}" title="${escapeHtml(outlierTooltip(mult))}">${mult}× ${t('media', 'avg')}</span>`
      : '';
    return `
      <a class="ytv-topvid-row" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}" target="_blank">
        ${v.thumbnail ? `<img class="ytv-topvid-thumb" src="${escapeHtml(v.thumbnail)}" alt="">` : '<div class="ytv-topvid-thumb"></div>'}
        <div class="ytv-topvid-meta">
          <div class="ytv-topvid-title">${escapeHtml(v.title)}</div>
          <div class="ytv-topvid-stats">${fmtNum(v.views)} ${t('vistas', 'views')} · ${fmtAge(ageDays, ageDays * 24)}${outlierHtml}</div>
        </div>
      </a>`;
  }).join('');
  return `<div class="ytv-section-label">${t('Top vídeos por vistas', 'Top videos by views')} <span class="ytv-hint">(${t('outliers marcados', 'outliers flagged')})</span></div><div class="ytv-topvids">${rows}</div>`;
}

function renderCompetitor(data) {
  if (!competitorViewCurrent(data) || data.outcome !== 'analysis') return '';
  data = data.data;
  const { channel, keywords, avgViews, uploadFrequency, topVideos } = data;
  const kwTags = (keywords || []).slice(0, 10).map(k =>
    `<span class="ytv-tag" data-kw="${escapeHtml(k)}">${escapeHtml(k)}</span>`
  ).join('');

  return `
    <div class="ytv-hint">${t('Procedencia y actualidad sin confirmar', 'Provenance and freshness unconfirmed')} · ${data.collectionStatus === 'partial' ? t('Cobertura parcial', 'Partial coverage') : t('Cobertura del lote', 'Batch coverage')}: ${data.totalVideosAvailable}/${data.totalVideosRequested}</div>
    <div class="ytv-ch-row">
      ${channel.thumbnail ? `<img class="ytv-ch-thumb" src="${escapeHtml(channel.thumbnail)}" alt="">` : ''}
      <div class="ytv-ch-meta">
        <div class="ytv-ch-name">${escapeHtml(channel.name)}</div>
        <div class="ytv-ch-sub">${fmtNum(channel.subscribers)} ${t('suscriptores', 'subscribers')}</div>
      </div>
    </div>
    <div class="ytv-grid4">
      <div class="ytv-stat"><b>${fmtNum(channel.totalViews)}</b><span>${t('Vistas totales', 'Total views')}</span></div>
      <div class="ytv-stat"><b>${fmtNum(avgViews)}</b><span>${t('Media vistas', 'Avg views')}</span></div>
      <div class="ytv-stat"><b>${channel.videoCount}</b><span>${t('Vídeos', 'Videos')}</span></div>
      <div class="ytv-stat"><b>${escapeHtml(uploadFrequency)}</b><span>${t('Frecuencia', 'Frequency')}</span></div>
    </div>
    ${renderTopVideos(topVideos, avgViews)}
    ${renderTitlePatterns(topVideos)}
    ${kwTags ? `<div class="ytv-section-label">${t('Keywords del canal', 'Channel keywords')} <span class="ytv-hint">(${t('clic para buscar', 'click to search')})</span></div><div class="ytv-tags">${kwTags}</div>` : ''}
    <button class="ytv-btn ytv-btn-dark ytv-btn-full ytv-btn-sm" id="ytv-ch-insight-btn">🕵️ ${t('¿Por qué funciona? (IA)', 'Why does this work? (AI)')}</button>
    <div id="ytv-ch-insight-result"></div>
    <a class="ytv-cta-link" href="${webHref(`https://ytubviral.com/competitors?utm_source=extension&utm_medium=panel`)}" target="_blank">${t('Ver análisis completo en YTubViral →', 'View full analysis on YTubViral →')}</a>
  `;
}

// P8 (vidIQ teardown) — "vídeos calientes ahora" para esta keyword: la señal de dato en
// vivo que más se nota de vidIQ en una búsqueda. Reutiliza las clases .ytv-topvid-* de P4
// (mismo look, sin CSS nuevo). El backend ya filtra a los últimos 30 días y ordena por VPH.
function renderTrendingNow(items) {
  if (!items || !items.length) return '';
  const rows = items.map(v => `
    <a class="ytv-topvid-row" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}" target="_blank">
      ${v.thumbnail ? `<img class="ytv-topvid-thumb" src="${escapeHtml(v.thumbnail)}" alt="">` : '<div class="ytv-topvid-thumb"></div>'}
      <div class="ytv-topvid-meta">
        <div class="ytv-topvid-title">${escapeHtml(v.title)}</div>
        <div class="ytv-topvid-stats">🔥 ${v.vph} VPH · ${fmtNum(v.views)} ${t('vistas', 'views')} · ${escapeHtml(v.channelName || '')}</div>
      </div>
    </a>`).join('');
  return `<div class="ytv-section-label">${t('Vídeos calientes ahora', 'Trending right now')}</div><div class="ytv-topvids">${rows}</div>`;
}

function renderKeywords(result) {
  if(!keywordsViewCurrent(result)||result.outcome!=='analysis')return '';
  const data=result.data;
  const levels = _lang === 'en'
    ? { low: '🟢 Low', medium: '🟡 Medium', high: '🔴 High' }
    : { low: '🟢 Baja', medium: '🟡 Media', high: '🔴 Alta' };
  const related = (data.relatedKeywords || []).slice(0, 8).map(k =>
    `<span class="ytv-tag ytv-tag-search" data-q="${encodeURIComponent(k)}">${escapeHtml(k)}</span>`
  ).join('');

  return `
    <div class="ytv-grid4">
      <div class="ytv-stat"><b>${levels[data.competition] || '-'}</b><span>${t('Competencia', 'Competition')}</span></div>
      <div class="ytv-stat ytv-opp-${data.competition}"><b>${data.opportunityScore===null?t('No disponible','Unavailable'):data.opportunityScore+'/100'}</b><span>${t('Oportunidad', 'Opportunity')}</span></div>
      <div class="ytv-stat"><b>${fmtNum(data.totalResults)}</b><span>${t('Resultados', 'Results')}</span></div>
      <div class="ytv-stat"><b>${data.avgViews===null?t('No disponible','Unavailable'):fmtNum(data.avgViews)}</b><span>${t('Vistas prom.', 'Avg views')}</span></div>
    </div>
    
    <div class="ytv-hint">${t('Procedencia, consentimiento y frescura sin confirmar.','Provenance, consent and freshness unconfirmed.')} ${data.sourceStatus==='cached-unconfirmed'?t('Caché recogida: ','Cached collection: '):t('Recogido: ','Collected: ')}${escapeHtml(data.collectedAt)}${data.cacheExpiresAt?' · '+t('Caduca: ','Expires: ')+escapeHtml(data.cacheExpiresAt):''}</div>
    <div class="ytv-hint">${data.collectionStatus==='partial'?t('Cobertura parcial. ','Partial coverage. '):''}${data.estimateStatus.startsWith('heuristic')?t('Estimación heurística sin confirmar.','Unconfirmed heuristic estimate.'):t('Datos insuficientes para estimar oportunidad.','Insufficient data to estimate opportunity.')}</div>
    ${data.trendingNow.length?'<div class="ytv-section-label">'+t('Vistas por hora al recoger la muestra','Views per hour when the sample was collected')+'</div>':''}
    ${data.trendingNow.map(v=>'<a class="ytv-topvid-row" href="https://www.youtube.com/watch?v='+encodeURIComponent(v.videoId)+'" target="_blank"><div class="ytv-topvid-meta"><div class="ytv-topvid-title">'+escapeHtml(v.title)+'</div><div class="ytv-topvid-stats">'+v.vph+' VPH · '+fmtNum(v.views)+' '+t('vistas','views')+' · '+escapeHtml(v.publishedAt)+'</div></div></a>').join('')}

    ${related ? `<div class="ytv-section-label">${t('Búsquedas relacionadas', 'Related searches')}</div><div class="ytv-tags">${related}</div>` : ''}
    <a class="ytv-cta-link" href="${webHref(`https://ytubviral.com/research?utm_source=extension&utm_medium=panel`)}" target="_blank">${t('Explorar más keywords →', 'Explore more keywords →')}</a>
  `;
}

function renderTitles(content) {
  const titles = content
    .split('\n')
    .map(l => l.replace(/^\d+\.\s*/, '').trim())
    .filter(l => l.length > 10)
    .slice(0, 5);

  if (!titles.length) {
    return `<div class="ytv-raw">${escapeHtml(content)}</div>`;
  }

  const html = titles.map(t => `<div class="ytv-title-item">${escapeHtml(t)}</div>`).join('');
  return `
    <div class="ytv-section-label">${t('Títulos generados', 'Generated titles')}</div>
    ${html}
    <a class="ytv-cta-link" href="${webHref(`https://ytubviral.com/generate?utm_source=extension&utm_medium=panel`)}" target="_blank">${t('Generar más contenido →', 'Generate more content →')}</a>
  `;
}

function scoreColor(score) {
  if (score >= 70) return '#22c55e';
  if (score >= 40) return '#eab308';
  return '#ef4444';
}

function fmtAge(days, hours) {
  if (days >= 365) return Math.floor(days / 365) + 'y';
  if (days >= 30) return Math.floor(days / 30) + 'mo';
  if (days >= 1) return days + 'd';
  return hours + 'h';
}

function fmtDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

// ── Outlier multiplier → percentile label ──────────────────────────

function outlierToPercentile(mult) {
  if (mult >= 10) return 'Top 1%';
  if (mult >= 7)  return 'Top 2%';
  if (mult >= 5)  return 'Top 5%';
  if (mult >= 3)  return 'Top 10%';
  return 'Top 20%';
}

// El badge "×N" (outlier) y el "N VPH" (vídeos calientes ahora) son dos métricas
// distintas que conviven en la extensión — sin etiqueta, un badge bien pequeño y
// aislado se puede confundir con vistas/hora. Javier lo reportó así en la página de
// canal (09/13): el tooltip deja el significado explícito en los 3 sitios donde el
// badge aparece solo, sin la palabra "outlier" ni el pie de "Top X%" al lado.
function outlierTooltip(mult) {
  return t(`${mult}× las vistas medias de este grupo — no son vistas por hora`, `${mult}x this group's average views — not views per hour`);
}

// ── Quick Wins — actionable tips from failed SEO checks ────────────

function renderQuickWins(checks) {
  const WIN_MAP = {
    title_length:    { tip: () => t('Ajusta el título a 30-70 caracteres para mejor CTR', 'Adjust title to 30-70 characters for better CTR'), pts: 8 },
    title_number:    { tip: () => t('Añade un número al título (ej: "5 estrategias...")', 'Add a number to the title (e.g. "5 strategies...")'), pts: 8 },
    title_caps:      { tip: () => t('Evita TODO EN MAYÚSCULAS en el título', 'Avoid ALL CAPS in the title'), pts: 4 },
    title_emoji:     { tip: () => t('Añade un emoji al inicio del título para llamar la atención', 'Add an emoji at the start of the title'), pts: 4 },
    title_power:     { tip: () => t('Añade una palabra gancho: "definitivo", "secreto", "fácil"', 'Add a power word: "ultimate", "secret", "easy"'), pts: 6 },
    desc_length:     { tip: () => t('Expande la descripción a más de 200 palabras', 'Expand description to 200+ words'), pts: 12 },
    desc_links:      { tip: () => t('Añade links en la descripción (redes, recursos)', 'Add links in the description (social, resources)'), pts: 5 },
    desc_timestamps: { tip: () => t('Añade timestamps (ej: 0:00 Intro · 1:30 Tema)', 'Add timestamps (e.g. 0:00 Intro · 1:30 Topic)'), pts: 6 },
    desc_hashtags:   { tip: () => t('Añade 3-5 hashtags al final de la descripción', 'Add 3-5 hashtags at the end of description'), pts: 5 },
    desc_cta:        { tip: () => t('Añade un CTA: "Suscríbete" o "Comenta abajo"', 'Add a CTA: "Subscribe" or "Comment below"'), pts: 8 },
    tags_count:      { tip: () => t('Añade tags hasta tener entre 5 y 20', 'Add tags to reach 5-20 total'), pts: 8 },
    tags_long:       { tip: () => t('Incluye tags de cola larga (frases de 3+ palabras)', 'Include long-tail tags (3+ word phrases)'), pts: 6 },
  };

  const wins = (checks || [])
    .filter(c => c.available!==false && c.ok===false && WIN_MAP[c.key])
    .slice(0, 3)
    .map(c => ({ ...WIN_MAP[c.key], pts:c.w }));

  if (!wins.length) {
    return `<div class="ytv-wins-perfect">${t('Sin mejoras confirmadas en estos criterios.','No confirmed improvements in these criteria.')}</div>`;
  }

  const pts = wins.reduce((a, w) => a + w.pts, 0);
  return `
    <div class="ytv-wins-section">
      <div class="ytv-wins-header">⚡ ${t('Ganancias rápidas', 'Quick Wins')} <span class="ytv-wins-pts">+${pts} ${t('pts posibles', 'pts possible')}</span></div>
      ${wins.map(w => `<div class="ytv-win-item">→ ${escapeHtml(w.tip())}</div>`).join('')}
    </div>
  `;
}

// ── Best Time to Post ──────────────────────────────────────────────

const bestTimeDisplays=new Map(),bestTimeViewReceipts=new WeakMap(),bestTimeViewSlots=new WeakMap(),bestTimeViewErrors=new WeakMap();
let bestTimeViewRevision=0;
function retireBestTimeViews(){bestTimeViewRevision++;for(const own of [...bestTimeDisplays.values()])own.retire();}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,'ytv_token'))retireBestTimeViews();});
document.addEventListener('yt-navigate-finish',retireBestTimeViews);
async function readBestTimeView(owner,extraCheck=()=>true){
 bestTimeDisplays.get(owner)?.retire();const own={owner,slot:{},href:location.href,revision:bestTimeViewRevision,deadline:performance.now()+30000,retired:false,nodes:[],observer:null,data:null,message:null};
 bestTimeDisplays.set(owner,own);bestTimeViewSlots.set(owner,own.slot);bestTimeViewErrors.delete(owner);let rejectWait,timer;
 const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>owner.isConnected&&bestTimeViewSlots.get(owner)===own.slot&&location.href===own.href&&bestTimeViewRevision===own.revision&&extraCheck();
 own.retire=()=>{if(!own.retired){own.retired=true;rejectWait(Error('No se pudo confirmar el análisis guardado.'));}clearTimeout(timer);own.observer?.disconnect();for(const n of own.nodes)if(n.isConnected&&owner.contains(n))n.remove();if(bestTimeDisplays.get(owner)===own)bestTimeDisplays.delete(owner);};
 own.check=()=>{if(own.retired||!own.scope()||performance.now()>=own.deadline||own.data&&own.data.expiresAt<=Date.now()||own.data?.dataQuality.analysisState==='historical'&&own.data.dataQuality.analysisExpiresAt<=Date.now()){own.retire();throw Error('No se pudo confirmar el análisis guardado.');}};
 timer=setTimeout(own.retire,30000);
 try{
  own.check();own.message=sendMsg({type:'BEST_TIME',trackUse:true});const d=await Promise.race([own.message,stopped]);own.check();
  if(!d||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()||typeof d.readRef!=='string'||!d.dataQuality||d.dataQuality.source!=='stored-best-time-analysis'||d.dataQuality.freshness!=='unconfirmed'||d.dataQuality.provenance!=='unconfirmed'||d.dataQuality.recommendation!=='unconfirmed'||!['absent','historical','expired'].includes(d.dataQuality.analysisState))throw Error('No se pudo confirmar el análisis guardado.');
  if(d.data!==null&&(!d.data||!Array.isArray(d.data.topSlots)||d.data.topSlots.length>3||d.data.topSlots.some(s=>!s||!['day','hour','score','videoCount'].every(k=>Number.isSafeInteger(s[k]))||s.day<0||s.day>6||s.hour<0||s.hour>23||s.score<1||s.score>100)||typeof d.data.analyzedAt!=='string'))throw Error('No se pudo confirmar el análisis guardado.');
  own.data=d;own.check();let activity=Object.freeze({usage:'unconfirmed',eventAt:null});
  try{
   const use=await Promise.race([sendMsg({type:'BEST_TIME_USE',readRef:d.readRef}),stopped]);own.check();
   const date=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
   if(!use||use.readRef!==d.readRef||typeof use.key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(use.key)||!date(use.observedAt)||Date.parse(use.observedAt)<Date.parse(d.observedAt)||Date.parse(use.observedAt)>Date.now()||!Number.isSafeInteger(use.expiresAt)||use.expiresAt<=Date.now()||use.expiresAt>Date.parse(use.observedAt)+25000||!(use.usage==='recorded'&&use.eventAt===use.observedAt||use.usage==='throttled'&&use.eventAt===null))throw Error('Actividad sin confirmar.');
   const ack=await Promise.race([sendMsg({type:'BEST_TIME_USE_ACK',readRef:d.readRef,key:use.key}),stopped]);own.check();
   if(!ack||ack.key!==use.key||ack.readRef!==d.readRef||ack.closed!==true||use.expiresAt<=Date.now())throw Error('Actividad sin confirmar.');
   activity=Object.freeze({usage:use.usage,eventAt:use.eventAt});
  }catch{own.check();}
  const result=Object.freeze({...d,activity,data:d.data===null?null:Object.freeze({...d.data,topSlots:Object.freeze(d.data.topSlots.map(s=>Object.freeze({...s}))),aiTip:d.data.aiTip===null?null:Object.freeze({...d.data.aiTip})}),dataQuality:Object.freeze({...d.dataQuality})});
  own.data=result;bestTimeViewReceipts.set(result,own);own.check();clearTimeout(timer);
  const horizon=result.dataQuality.analysisState==='historical'?Math.min(result.expiresAt,result.dataQuality.analysisExpiresAt):result.expiresAt;
  timer=setTimeout(own.retire,Math.max(1,Math.min(horizon-Date.now(),own.deadline-performance.now())));
  own.observer=new MutationObserver(()=>{try{own.check();}catch{}});own.observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});return result;
 }catch(e){bestTimeViewErrors.set(owner,own);own.retire();throw e;}
}
function bestTimeViewCurrent(d){const own=d&&bestTimeViewReceipts.get(d);if(!own||own.data!==d)return false;try{own.check();return true;}catch{return false;}}
async function loadBestTimeView(owner,hint=false,extraCheck=()=>true){
 if(!owner)return;owner.innerHTML=renderLoading(t('Leyendo análisis guardado...','Reading stored analysis...'));
 try{const d=await readBestTimeView(owner,extraCheck);if(!bestTimeViewCurrent(d))return;owner.innerHTML=`<div class="ytv-besttime-original">${hint?renderBestTimeHint(d):renderBestTime(d)}${renderBestTimeActivity(d)}</div>`;const own=bestTimeViewReceipts.get(d),node=owner.querySelector('.ytv-besttime-original');if(node&&node.isConnected&&owner.contains(node))own.nodes.push(node);}
 catch(e){if(bestTimeViewErrors.get(owner)?.scope())owner.innerHTML=renderError(e.message);}
}
function bestTimeDate(d){return escapeHtml(d.data.analyzedAt);}
function renderBestTimeActivity(d){
 if(!bestTimeViewCurrent(d))return '';
 const a=d.activity;if(a?.usage==='recorded')return `<div class="ytv-hint">${t('Uso registrado:','Use recorded:')} ${escapeHtml(a.eventAt)}</div>`;
 if(a?.usage==='throttled')return `<div class="ytv-hint">${t('Uso confirmado; ya registrado en este intervalo.','Use confirmed; already recorded in this interval.')}</div>`;
 return `<div class="ytv-hint">${t('Registro de uso sin confirmar.','Use record unconfirmed.')}</div>`;
}
function renderBestTime(d) {
  if(!bestTimeViewCurrent(d))return renderError(t('Lectura sin confirmar.','Read unconfirmed.'));
  const data=d.data;
  const link=`<a href="${webHref(`https://ytubviral.com/best-time?utm_source=extension&utm_medium=panel`)}" target="_blank" class="ytv-cta-link">${t('Consultar análisis →','View analysis →')}</a>`;
  if(data===null)return `<div class="ytv-besttime-empty">${t('No hay análisis guardado en esta lectura.','No stored analysis in this read.')}</div>${link}`;
  if(d.dataQuality.analysisState==='expired')return `<div class="ytv-besttime-empty">${t('Análisis caducado del','Expired analysis from')} ${bestTimeDate(d)}. ${t('No es una recomendación actual.','Not a current recommendation.')}</div>${link}`;

  const DAY_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const DAY_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayNames = _lang === 'en' ? DAY_EN : DAY_ES;

  const topSlots = (data.topSlots || []).slice(0, 3);
  const aiTip = data.aiTip ? (_lang === 'en' ? data.aiTip.en : data.aiTip.es) : null;

  const medals = ['🥇', '🥈', '🥉'];
  const slotsHtml = topSlots.map((slot, i) => `
    <div class="ytv-besttime-slot">
      <span class="ytv-besttime-medal">${medals[i]}</span>
      <span class="ytv-besttime-day">${dayNames[slot.day] || ''}</span>
      <span class="ytv-besttime-hour">${String(slot.hour).padStart(2, '0')}:00 UTC</span>
      <div class="ytv-besttime-bar"><div class="ytv-besttime-fill" style="width:${slot.score}%"></div></div>
    </div>
  `).join('');

  return `
    <div class="ytv-hint">${t('Análisis guardado del','Stored analysis from')} ${bestTimeDate(d)} · ${t('procedencia y frescura sin confirmar','provenance and freshness unconfirmed')}</div>
    <div class="ytv-besttime-slots">${slotsHtml}</div>
    ${aiTip ? `<div class="ytv-besttime-tip">${t('Consejo guardado; sin confirmar:','Stored tip; unconfirmed:')} ${escapeHtml(aiTip)}</div>` : ''}
    ${link}
  `;
}

// Studio reads share only a live native background request; no stored authority.
function renderBestTimeHint(d) {
    if(!bestTimeViewCurrent(d))return '';
    if(d.data===null||d.dataQuality.analysisState==='expired')return renderBestTime(d);
    const top=d.data.topSlots[0];
    if(!top)return `<div class="ytv-hint">${t('Análisis guardado sin franjas:','Stored analysis without slots:')} ${bestTimeDate(d)}</div>`;
    const DAY_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const DAY_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayName = (_lang === 'en' ? DAY_EN : DAY_ES)[top.day] || '';
    return `<div class="ytv-besttime-hint">${t('Franja del análisis guardado','Slot from stored analysis')} (${bestTimeDate(d)}): <b>${dayName} ${String(top.hour).padStart(2, '0')}:00 UTC</b> · ${t('frescura sin confirmar','freshness unconfirmed')}</div>`;
}

// ── Scorecard renderer ──────────────────────────────────────────────

function renderScorecard(d) {
  if(!scorecardViewCurrent(d))return renderError(t('Datos sin confirmar.','Data unconfirmed.'));
  const color = d.score===null?'#777':scoreColor(d.score);
  const engColor = d.engagement===null?'#777':d.engagement >= 5 ? '#22c55e' : d.engagement >= 2 ? '#eab308' : '#ef4444';
  const vphStr = d.vph===null?'—':d.vph >= 1000 ? fmtNum(Math.round(d.vph)) : d.vph.toFixed(1);

  const outlierBadge = d.outlierMultiplier > 0
    ? `<span class="ytv-outlier-badge ${d.outlierMultiplier >= 5 ? 'ytv-outlier-green' : d.outlierMultiplier >= 2 ? 'ytv-outlier-yellow' : 'ytv-outlier-gray'}" title="${escapeHtml(scorecardOutlierTooltip())}">×${d.outlierMultiplier}</span>`
    : '';

  return `
    <div class="ytv-sc-ring" style="--score-color: ${color}; --score-pct: ${d.score??0}">
      <span class="ytv-sc-ring-num">${d.score??'—'}</span>
    </div>
    ${outlierBadge}
    <div class="ytv-sc-metrics">
      <div class="ytv-sc-metric" title="${escapeHtml(d.vphRecent?t('Media del intervalo','Interval average')+': '+d.velocityInterval.from+' → '+d.velocityInterval.to:t('Media de toda la vida del vídeo','Lifetime average'))}">
        <span class="ytv-sc-val">${vphStr}</span>
        <span class="ytv-sc-label">${d.vphRecent?t('VPH intervalo','Interval VPH'):t('VPH media','Average VPH')}</span>
      </div>
      <div class="ytv-sc-sep"></div>
      <div class="ytv-sc-metric">
        <span class="ytv-sc-val" style="color:${engColor}">${d.engagement===null?'—':d.engagement+'%'}</span>
        <span class="ytv-sc-label">${t('Interacción', 'Engagement')}</span>
      </div>
      <div class="ytv-sc-sep"></div>
      <div class="ytv-sc-metric">
        <span class="ytv-sc-val">${d.likesRatio===null?'—':d.likesRatio+'%'}</span>
        <span class="ytv-sc-label">${t('Me gusta', 'Likes')}</span>
      </div>
      <div class="ytv-sc-sep"></div>
      <div class="ytv-sc-metric">
        <span class="ytv-sc-val">${fmtAge(d.ageDays, d.ageHours)}</span>
        <span class="ytv-sc-label">${t('Edad', 'Age')}</span>
      </div>
    </div>
    <div class="ytv-hint">${scorecardQualityNote()}</div>
    <div class="ytv-sc-expand-icon" title="${t('Expandir', 'Expand')}">▼</div>
  `;
}

function renderScorecardExpanded(d) {
  if(!scorecardViewCurrent(d))return renderError(t('Datos sin confirmar.','Data unconfirmed.'));
  const color = d.score===null?'#777':scoreColor(d.score);

  // Stats grid
  const statsHtml = `
    <div class="ytv-sc-stats">
      <div class="ytv-sc-stat-item"><b>${d.views===null?'—':fmtNum(d.views)}</b><span>${t('Vistas', 'Views')}</span></div>
      <div class="ytv-sc-stat-item"><b>${d.likes===null?'—':fmtNum(d.likes)}</b><span>${t('Me gusta', 'Likes')}</span></div>
      <div class="ytv-sc-stat-item"><b>${d.comments===null?'—':fmtNum(d.comments)}</b><span>${t('Comentarios', 'Comments')}</span></div>
      <div class="ytv-sc-stat-item"><b>${d.durationSec===null?'—':fmtDuration(d.durationSec)}</b><span>${t('Duración', 'Duration')}</span></div>
      <div class="ytv-sc-stat-item"><b>${d.channelAvgViews===null?'—':fmtNum(d.channelAvgViews)}</b><span>${t('Media total del canal', 'Lifetime channel average')}</span></div>
      ${d.outlierMultiplier > 0 ? `<div class="ytv-sc-stat-item ytv-sc-stat-outlier"><b>×${d.outlierMultiplier}</b><span>${t('Ratio frente a la media','Ratio against average')}</span></div>` : ''}
    </div>
  `;

  // SEO checklist
  const checkLabels = {
    title_length: t('Largo título', 'Title length'),
    title_number: t('Números', 'Numbers'),
    title_caps: t('No ALL CAPS', 'No ALL CAPS'),
    title_emoji: 'Emoji',
    title_power: t('Palabra poder', 'Power word'),
    desc_length: t('Descripción larga', 'Long description'),
    desc_links: 'Links',
    desc_timestamps: 'Timestamps',
    desc_hashtags: 'Hashtags',
    desc_cta: 'CTA',
    tags_count: t('5-20 tags', '5-20 tags'),
    tags_long: t('Tags largos', 'Long-tail tags'),
    thumbnail: 'Thumbnail',
    captions: t('Subtítulos', 'Captions'),
    engagement: 'Engagement >3%',
    duration: t('8-20 min', '8-20 min'),
  };

  const checksHtml = (d.checks || []).map(c => {
    const icon = c.available===false ? '❔' : c.ok ? '✅' : '❌';
    const label = checkLabels[c.key] || c.key;
    return `<span class="ytv-sc-check-pill ${c.available===false?'':c.ok?'ytv-sc-check-pass':'ytv-sc-check-fail'}">${icon} ${escapeHtml(label)}${c.available===false?' · '+t('sin confirmar','unconfirmed'):''}</span>`;
  }).join('');

  // Tags
  const tagsHtml = (d.tags || []).slice(0, 15).map(tag =>
    `<span class="ytv-tag" data-kw="${escapeHtml(tag)}">${escapeHtml(tag)}</span>`
  ).join('');

  // P7 — la vista expandida era un muro de secciones apiladas (score, quick wins, tags,
  // mejor hora, comentarios, todo visible a la vez → scroll interminable). 3 pestañas
  // internas agrupan por intención: "Resumen" (lo que hay que arreglar ya), "Tags y hora"
  // (metadata de apoyo), "Comentarios" (bajo demanda, como antes — no cambia su coste).
  return `
    <div class="ytv-sc-expanded">
      ${statsHtml}

      <div class="ytv-sc-tabs">
        <button class="ytv-sc-tab ytv-sc-tab-active" data-sctab="resumen">${t('Resumen', 'Overview')}</button>
        <button class="ytv-sc-tab" data-sctab="tags">${t('Tags y hora', 'Tags & time')}</button>
        <button class="ytv-sc-tab" data-sctab="comments">${t('Comentarios', 'Comments')}</button>
      </div>

      <div class="ytv-sc-tabpanel" data-scpanel="resumen">
        <div class="ytv-sc-section">
          <div class="ytv-sc-section-title">${t('Puntuación SEO', 'SEO Score')} <span style="color:${color};font-weight:800">${d.score===null?'—':d.score}/100</span></div>
          <div class="ytv-hint">${scorecardQualityNote()}</div>
          <div class="ytv-sc-checks-grid">${checksHtml}</div>
        </div>
        ${renderQuickWins(d.checks)}
      </div>

      <div class="ytv-sc-tabpanel ytv-sc-tabpanel-hidden" data-scpanel="tags">
        ${d.tags?.length ? `
          <div class="ytv-sc-section">
            <div class="ytv-sc-section-title">${t('Etiquetas', 'Tags')} <span class="ytv-hint">(${d.tags.length})</span> <button class="ytv-btn ytv-btn-sm ytv-btn-dark ytv-copy-tags-btn" style="margin-left:auto">📋 ${t('Copiar todo', 'Copy all')}</button></div>
            <div class="ytv-tags">${tagsHtml}</div>
          </div>
        ` : `<div class="ytv-hint" style="padding:4px 0">${d.dataQuality.tags==='unconfirmed'?t('Tags sin confirmar.','Tags unconfirmed.'):t('Sin tags.', 'No tags.')}</div>`}
        <div class="ytv-sc-section">
          <div class="ytv-sc-section-title">${t('Mejor hora de publicar', 'Best Time to Post')}</div>
          <div id="ytv-sc-besttime-area">${renderLoading(t('Cargando...', 'Loading...'))}</div>
        </div>
      </div>

      <div class="ytv-sc-tabpanel ytv-sc-tabpanel-hidden" data-scpanel="comments">
        <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-sc-btn-comments">${t('💬 Cargar análisis', '💬 Load analysis')}</button>
        <div id="ytv-sc-comments-area"></div>
      </div>

      <div class="ytv-sc-actions">
        <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-sc-btn-competitor">${t('🔍 Analizar canal', '🔍 Analyze channel')} <span class="ytv-pro-badge">PRO</span></button>
        <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-sc-btn-titles">${t('✨ Generar títulos', '✨ Generate titles')}</button>
        <a href="${webHref(`https://ytubviral.com/optimize?v=${d.videoId}&utm_source=extension&utm_medium=panel`)}" target="_blank" class="ytv-btn ytv-btn-red ytv-btn-sm">${t('⚡ Optimizar', '⚡ Optimize')}</a>
      </div>
      <div id="ytv-sc-action-results"></div>
      <div style="margin-top:8px;font-size:10px;color:#777;line-height:1.4">
        ${t('SEO Score, VPH y estimaciones son métricas propias de YTubViral — no datos oficiales de YouTube.',
            'SEO Score, VPH and estimates are YTubViral\'s own metrics — not official YouTube data.')}
      </div>
    </div>
  `;
}

// ============================================================
// API actions
// ============================================================

const competitorViewDisplays=new Map(),competitorViewReceipts=new WeakMap();let competitorViewRevision=0;
function retireCompetitorViews(){competitorViewRevision++;for(const own of [...competitorViewDisplays.values()])own.retire();}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang')))retireCompetitorViews();});
document.addEventListener('yt-navigate-finish',retireCompetitorViews);
function competitorViewCurrent(result){const own=result&&competitorViewReceipts.get(result);if(!own||own.data!==result)return false;try{own.check();return true;}catch{return false;}}
function competitorViewError(code){return renderError(code==='pro_required'?t('Plan Pro requerido. Actualiza en ytubviral.com','Pro plan required. Upgrade at ytubviral.com'):code==='not_logged_in'?t('Inicia sesión en la extensión.','Sign in to the extension.'):code==='channel_not_found'?t('No se encontró el canal.','Channel not found.'):code==='invalid_selection'?t('No se pudo confirmar el canal seleccionado.','Could not confirm the selected channel.'):t('El análisis no está confirmado. No se repetirá automáticamente.','Analysis is unconfirmed. It will not be retried automatically.'));}
async function runCompetitor(resultsEl,url,extraCheck=()=>true){
 if(!resultsEl)return;const input=typeof url==='string'?url.trim():url,language=_lang;
 const previous=competitorViewDisplays.get(resultsEl);if(previous&&!previous.closed){if(previous.input===input&&previous.language===language&&previous.scope())return previous.wait;return;}
 previous?.retire();if(competitorViewDisplays.size>=32)return;
 const own={owner:resultsEl,input,language,href:location.href,revision:competitorViewRevision,viewRef:crypto.randomUUID(),startedAt:Date.now(),deadline:performance.now()+60000,retired:false,closed:false,data:null,nodes:[]};competitorViewDisplays.set(resultsEl,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>resultsEl.isConnected&&location.href===own.href&&_lang===own.language&&own.revision===competitorViewRevision&&competitorViewDisplays.get(resultsEl)===own&&extraCheck()&&own.nodes.every(n=>n.isConnected&&resultsEl.contains(n));
 own.retire=()=>{if(!own.retired){own.retired=true;rejectWait(Error('competitor_unconfirmed'));}clearTimeout(own.timer);own.observer?.disconnect();for(const node of own.nodes.splice(0))if(node.isConnected&&resultsEl.contains(node))node.remove();if(!resultsEl.isConnected||own.revision!==competitorViewRevision||location.href!==own.href)if(competitorViewDisplays.get(resultsEl)===own)competitorViewDisplays.delete(resultsEl);};
 own.check=()=>{if(!own.scope()||own.retired||performance.now()>=own.deadline||Date.now()<own.startedAt||own.data&&own.data.expiresAt<=Date.now()){own.retire();throw Error('competitor_unconfirmed');}};
 const paint=html=>{resultsEl.innerHTML='<div class="ytv-competitor-original">'+html+'</div>';const node=resultsEl.querySelector('.ytv-competitor-original');if(node&&resultsEl.contains(node))own.nodes.push(node);};
 own.timer=setTimeout(own.retire,60000);own.observer=new MutationObserver(()=>{try{own.check();}catch{}});own.observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});resultsEl.innerHTML=renderLoading(t('Analizando canal...','Analyzing channel...'));
 const producer=(async()=>{try{
  own.check();const data=await Promise.race([sendMsg({type:'COMPETITOR',url:input,lang:language,viewRef:own.viewRef}),stopped]);own.check();
  if(!data||data.viewRef!==own.viewRef||typeof data.readRef!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.readRef)||data.input!==input||data.language!==language||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>Date.now()+60000||!['analysis','rejected'].includes(data.outcome)||data.outcome==='analysis'&&(!data.data||data.data.input!==input||data.data.language!==language||!Array.isArray(data.data.topVideos))||data.outcome==='rejected'&&!['pro_required','not_logged_in','invalid_selection','channel_not_found'].includes(data.code))throw Error('competitor_unconfirmed');
  own.data=data;own.check();const ack=await Promise.race([sendMsg({type:'COMPETITOR_ACK',readRef:data.readRef,viewRef:own.viewRef}),stopped]);own.check();if(!ack||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef||ack.closed!==true)throw Error('competitor_unconfirmed');
  const analysis=data.outcome==='analysis'?Object.freeze({...data.data,channel:Object.freeze({...data.data.channel}),topVideos:Object.freeze(data.data.topVideos.map(v=>Object.freeze({...v}))),keywords:Object.freeze([...data.data.keywords]),unavailableVideoIds:Object.freeze([...data.data.unavailableVideoIds])}):undefined;
  const result=Object.freeze({...data,...(analysis?{data:analysis}:{})});own.data=result;own.closed=true;competitorViewReceipts.set(result,own);own.check();paint(result.outcome==='analysis'?renderCompetitor(result):competitorViewError(result.code));
  if(result.outcome==='analysis'){
   resultsEl.querySelectorAll('.ytv-tag[data-kw]').forEach(tag=>tag.addEventListener('click',()=>{if(competitorViewCurrent(result))window.open('https://www.youtube.com/results?search_query='+encodeURIComponent(tag.dataset.kw),'_blank');}));
   const insightBtn=resultsEl.querySelector('#ytv-ch-insight-btn'),insightResult=resultsEl.querySelector('#ytv-ch-insight-result');if(insightBtn&&insightResult)insightBtn.addEventListener('click',async()=>{if(!competitorViewCurrent(result)||!resultsEl.contains(insightBtn)||!resultsEl.contains(insightResult))return;const topTitles=analysis.topVideos.slice(0,5).map(v=>'- '+v.title).join('\n');if(!topTitles){insightResult.innerHTML=renderError(t('Sin vídeos suficientes para analizar','Not enough videos to analyze'));return;}insightResult.innerHTML=renderLoading(t('Analizando patrón...','Analyzing pattern...'));try{const gen=await generateForView(insightResult,{template:'channel_insight',lang:language,inputs:{channelName:analysis.channel.name,topTitles,keywords:analysis.keywords.slice(0,8).join(', ')}},()=>competitorViewCurrent(result)&&resultsEl.contains(insightBtn)&&resultsEl.contains(insightResult));if(!generationViewCurrent(gen))return;const text=gen.content||'';paintGeneration(insightResult,gen,gen.outcome==='rejected'?renderError(gen.code):'<div class="ytv-ch-insight">'+escapeHtml(text).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\n/g,'<br>')+'</div>');}catch(e){if(competitorViewCurrent(result)&&resultsEl.contains(insightResult))insightResult.innerHTML=renderError(e.message);}});
  }
  clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),result.expiresAt-Date.now())));return result;
 }catch(e){own.retire();if(own.scope())paint(competitorViewError(e.message==='not_logged_in'?'not_logged_in':'competitor_unconfirmed'));}})();own.wait=producer;return producer;
}

function keywordsViewFreeze(v){if(v&&typeof v==='object'){for(const x of Object.values(v))keywordsViewFreeze(x);Object.freeze(v);}return v;}
const keywordsViewDisplays=new Map(),keywordsViewReceipts=new WeakMap();let keywordsViewRevision=0;
function retireKeywordsViews(){keywordsViewRevision++;for(const own of [...keywordsViewDisplays.values()])own.retire();}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang')))retireKeywordsViews();});
document.addEventListener('yt-navigate-finish',retireKeywordsViews);
function keywordsViewCurrent(result){const own=result&&keywordsViewReceipts.get(result);if(!own||own.data!==result)return false;try{own.check();return true;}catch{return false;}}
function keywordsViewError(code){return renderError(code==='not_logged_in'?t('Inicia sesión en la extensión.','Sign in to the extension.'):code==='invalid_keyword'?t('No se pudo confirmar la búsqueda seleccionada.','Could not confirm the selected search.'):t('El análisis no está confirmado. No se repetirá automáticamente.','Analysis is unconfirmed. It will not be retried automatically.'));}
async function runKeywords(resultsEl,keyword,extraCheck=()=>true){
 if(!resultsEl)return;const input=typeof keyword==='string'?keyword.trim():keyword,language=_lang;
 const previous=keywordsViewDisplays.get(resultsEl);if(previous&&!previous.closed){if(previous.input===input&&previous.language===language&&previous.scope())return previous.wait;return;}
 previous?.retire();if(keywordsViewDisplays.size>=32)return;
 const own={owner:resultsEl,input,language,href:location.href,revision:keywordsViewRevision,viewRef:crypto.randomUUID(),startedAt:Date.now(),deadline:performance.now()+60000,retired:false,closed:false,data:null,nodes:[]};keywordsViewDisplays.set(resultsEl,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>resultsEl.isConnected&&location.href===own.href&&_lang===own.language&&own.revision===keywordsViewRevision&&keywordsViewDisplays.get(resultsEl)===own&&extraCheck()&&own.nodes.every(n=>n.isConnected&&resultsEl.contains(n));
 own.retire=()=>{if(!own.retired){own.retired=true;void sendMsg({type:'KEYWORDS_RETIRE',viewRef:own.viewRef}).catch(()=>{});rejectWait(Error('keywords_unconfirmed'));}clearTimeout(own.timer);own.observer?.disconnect();for(const node of own.nodes.splice(0))if(node.isConnected&&resultsEl.contains(node))node.remove();if(!resultsEl.isConnected||own.revision!==keywordsViewRevision||location.href!==own.href)if(keywordsViewDisplays.get(resultsEl)===own)keywordsViewDisplays.delete(resultsEl);};
 own.check=()=>{if(!own.scope()||own.retired||performance.now()>=own.deadline||Date.now()<own.startedAt||own.data&&own.data.expiresAt<=Date.now()){own.retire();throw Error('keywords_unconfirmed');}};
 const paint=html=>{resultsEl.innerHTML='<div class="ytv-keywords-original">'+html+'</div>';const node=resultsEl.querySelector('.ytv-keywords-original');if(node&&resultsEl.contains(node))own.nodes.push(node);};
 own.timer=setTimeout(own.retire,60000);own.observer=new MutationObserver(()=>{try{own.check();}catch{}});own.observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});resultsEl.innerHTML=renderLoading(t('Analizando keyword...','Analyzing keyword...'));
 const producer=(async()=>{try{
  own.check();const data=await Promise.race([sendMsg({type:'KEYWORDS',keyword:input,lang:language,viewRef:own.viewRef}),stopped]);own.check();
  if(!data||data.viewRef!==own.viewRef||typeof data.readRef!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.readRef)||data.input!==input||data.language!==language||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>Date.now()+60000||!['analysis','rejected'].includes(data.outcome)||data.outcome==='analysis'&&(!data.data||typeof data.data.keyword!=='string'||data.data.keyword.toLowerCase()!==input.toLowerCase()||data.data.profile!=='keywords-native-v1'||!['cached-unconfirmed','collected-unconfirmed'].includes(data.data.sourceStatus)||data.data.language!==language||!Array.isArray(data.data.topVideos))||data.outcome==='rejected'&&!['not_logged_in','invalid_keyword'].includes(data.code))throw Error('keywords_unconfirmed');
  keywordsViewFreeze(data);own.data=data;own.check();const ack=await Promise.race([sendMsg({type:'KEYWORDS_ACK',readRef:data.readRef,viewRef:own.viewRef}),stopped]);own.check();if(!ack||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef||ack.closed!==true)throw Error('keywords_unconfirmed');
  const analysis=data.outcome==='analysis'?data.data:undefined;
  const result=Object.freeze({...data,...(analysis?{data:analysis}:{})});own.data=result;own.closed=true;keywordsViewReceipts.set(result,own);own.check();paint(result.outcome==='analysis'?renderKeywords(result):keywordsViewError(result.code));
  if(result.outcome==='analysis')resultsEl.querySelectorAll('.ytv-tag-search[data-q]').forEach(tag=>tag.addEventListener('click',()=>{if(keywordsViewCurrent(result)&&resultsEl.contains(tag))location.href='https://www.youtube.com/results?search_query='+tag.dataset.q;}));
  clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),result.expiresAt-Date.now())));return result;
 }catch(e){own.retire();if(own.scope())paint(keywordsViewError(e.message==='not_logged_in'?'not_logged_in':'keywords_unconfirmed'));}})();own.wait=producer;return producer;
}


async function runGenerate(resultsEl, videoTitle) {
 resultsEl.innerHTML=renderLoading(t('Generando títulos con IA...','Generating titles with AI...'));
 try{const data=await generateForView(resultsEl,{template:'title',inputs:{tema:videoTitle,tono:'informativo',duracion:'10'}},()=>getVideoInfo().title===videoTitle);paintGeneration(resultsEl,data,data.outcome==='rejected'?renderError(data.code):renderTitles(data.content));}catch(e){if(resultsEl.isConnected)resultsEl.innerHTML=renderError(e.message);}
}

// ── Comments Intelligence ─────────────────────────────────────────

const commentsDisplays = new Map();
function retireCommentsDisplays() {
  for (const [container, original] of commentsDisplays) { original.retire(); if (container.isConnected) container.innerHTML=''; }
  commentsDisplays.clear();
}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,'ytv_token'))retireCommentsDisplays();});
document.addEventListener('yt-navigate-finish',()=>{for(const [container,original] of commentsDisplays)if(!container.isConnected||original.href!==location.href){original.retire();if(container.isConnected)container.innerHTML='';commentsDisplays.delete(container);}});

async function loadComments(container, videoId) {
  commentsDisplays.get(container)?.retire();
  for (const [node, old] of commentsDisplays) if (!node.isConnected) { old.retire(); commentsDisplays.delete(node); }
  const original = { href:location.href }, revision = studioSeoSessionRevision, deadline = performance.now()+60_000;
  let retired=false, rejectWait, data;
  const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
  original.retire=()=>{if(!retired){retired=true;rejectWait(Error('No se pudo confirmar el análisis de comentarios.'));}};
  commentsDisplays.set(container,original);
  const current=()=>commentsDisplays.get(container)===original && container.isConnected && location.href===original.href && studioSeoSessionRevision===revision;
  const check=()=>{if(!current()||performance.now()>=deadline)original.retire();if(retired||data&&data.expiresAt<=Date.now())throw Error('No se pudo confirmar el análisis de comentarios.');};
  const timer=setTimeout(original.retire,60_000);
  container.innerHTML = renderLoading(t('Cargando comentarios...', 'Loading comments...'));
  try {
    check(); data = await Promise.race([sendMsg({ type: 'COMMENTS', videoId }),stopped]); check();
    if(data.videoId!==videoId || !Number.isSafeInteger(data.expiresAt) || data.expiresAt<=Date.now())throw Error('No se pudo confirmar el análisis de comentarios.');

    if (data.commentsDisabled) {
      container.innerHTML = `<div class="ytv-hint" style="padding:8px">${t('Comentarios desactivados', 'Comments disabled')}</div>`;
      return;
    }

    if (data.totalComments === 0) {
      container.innerHTML = `<div class="ytv-hint" style="padding:8px">${t('Sin comentarios en la muestra', 'No comments in this sample')}</div>`;
      return;
    }

    const s = data.sentiment || {};
    const posW = Math.round((s.positive || 0) * 100);
    const negW = Math.round((s.negative || 0) * 100);
    const neuW = 100 - posW - negW;

    const sentimentHtml = `
      <div class="ytv-sentiment-bar">
        <div class="ytv-sentiment-pos" style="width:${posW}%" title="${t('Positivo', 'Positive')} ${posW}%"></div>
        <div class="ytv-sentiment-neg" style="width:${negW}%" title="${t('Negativo', 'Negative')} ${negW}%"></div>
        <div class="ytv-sentiment-neu" style="width:${neuW}%" title="${t('Neutro', 'Neutral')} ${neuW}%"></div>
      </div>
      <div class="ytv-sentiment-labels">
        <span style="color:#22c55e">👍 ${posW}%</span>
        <span style="color:#ef4444">👎 ${negW}%</span>
        <span style="color:#9ca3af">😐 ${neuW}%</span>
      </div>
    `;

    const topHtml = (data.topByLikes || []).slice(0, 3).map(c => `
      <div class="ytv-comment-item">
        <div class="ytv-comment-author">${escapeHtml(c.author)} <span class="ytv-hint">❤️ ${c.likes}</span></div>
        <div class="ytv-comment-text">${escapeHtml(c.text).substring(0, 200)}${c.text.length > 200 ? '...' : ''}</div>
      </div>
    `).join('');

    // The reply button used to be hidden for non-Pro users. Generation is no longer
    // Pro-only — Free has a monthly quota, same as the web — so everyone gets the button
    // and the server decides when the quota runs out.
    const questionsHtml = (data.questions || []).slice(0, 5).map(c => `
      <div class="ytv-comment-item ytv-comment-question">
        <div class="ytv-comment-author">${escapeHtml(c.author)} <span class="ytv-hint">❤️ ${c.likes}</span></div>
        <div class="ytv-comment-text">${escapeHtml(c.text).substring(0, 200)}${c.text.length > 200 ? '...' : ''}</div>
        <button class="ytv-btn ytv-btn-sm ytv-btn-dark ytv-btn-reply" data-comment="${escapeHtml(c.text.substring(0, 300))}">${t('🤖 Responder con IA', '🤖 AI Reply')}</button>
        <div class="ytv-reply-area"></div>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="ytv-comments-section">
        <div class="ytv-sc-section-title">${t('Sentimiento por palabras clave', 'Keyword sentiment')} <span class="ytv-hint">(${data.totalComments} ${t('analizados', 'analyzed')})</span></div>
        <div class="ytv-hint">${t('Muestra de hasta 100 comentarios por relevancia. Actualidad sin confirmar.', 'Sample of up to 100 comments by relevance. Freshness unconfirmed.')}</div>
        ${sentimentHtml}

        ${topHtml ? `<div class="ytv-sc-section-title" style="margin-top:12px">${t('Top comentarios', 'Top comments')}</div>${topHtml}` : ''}

        ${questionsHtml ? `<div class="ytv-sc-section-title" style="margin-top:12px">${t('Preguntas', 'Questions')} <span class="ytv-hint">(${data.questions.length})</span></div>${questionsHtml}` : ''}
      </div>
    `;

    // Wire AI Reply buttons
    container.querySelectorAll('.ytv-btn-reply').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if(!current()||retired||data.expiresAt<=Date.now())return;
        const replyArea = btn.nextElementSibling;
        replyArea.innerHTML = renderLoading(t('Generando...', 'Generating...'));
        try {
          const { title } = getVideoInfo();
          const comment=btn.dataset.comment;
          const gen=await generateForView(replyArea,{template:'reply',inputs:{comment,videoTitle:title}},()=>current()&&!retired&&data.expiresAt>Date.now()&&container.contains(btn)&&btn.dataset.comment===comment&&getVideoInfo().title===title);
          check();if(gen.outcome==='rejected'){paintGeneration(replyArea,gen,renderError(gen.code));return;}
          const replyText=gen.content;
          paintGeneration(replyArea,gen, `<div class="ytv-reply-text">${escapeHtml(replyText)}</div><button class="ytv-btn ytv-btn-sm ytv-btn-copy">${t('📋 Copiar', '📋 Copy')}</button>`);
          if(!generationViewCurrent(gen))return;replyArea.querySelector('.ytv-btn-copy').addEventListener('click', (ev) => {
            ev.stopPropagation();
            if(!generationViewCurrent(gen)||!replyArea.contains(ev.target))return;
            navigator.clipboard.writeText(replyText);
            ev.target.textContent = '✓';
          });
        } catch (err) {
          replyArea.innerHTML = renderError(err.message);
        }
      });
    });
  } catch (e) {
    if(current())container.innerHTML = renderError(e.message);
  } finally {clearTimeout(timer);}
}


// ============================================================
// E2: Channel Stats widget
// ============================================================

function renderChannelStatsWidget(d) {
  if(!channelStatsViewCurrent(d)||d.outcome!=='available')return '';
  const ch = d.channel;
  const g = d.growth;
  const m = d.monetization;

  function delta(n) {
    if (n === 0) return '<span style="color:#666">—</span>';
    const sign = n > 0 ? '+' : '';
    const color = n > 0 ? '#22c55e' : '#ef4444';
    return `<span style="color:${color}">${sign}${fmtNum(n)}</span>`;
  }

  // Mini sparkline SVG from data
  let sparkSvg = '';
  if (d.sparkline?.length >= 2) {
    const vals = d.sparkline.map(s => s.subs);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min || 1;
    const w = 120, h = 28;
    const points = vals.map((v, i) => {
      const x = (i / (vals.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 4) - 2;
      return `${x},${y}`;
    }).join(' ');
    sparkSvg = `<svg width="${w}" height="${h}" class="ytv-cs-spark"><polyline points="${points}" fill="none" stroke="#ff0000" stroke-width="1.5"/></svg>`;
  }

  // Monetization bar
  const overallPct = Math.round((m.subsPct + m.watchPct) / 2);
  const etaText = m.subsEtaDays != null
    ? (m.subsEtaDays <= 30 ? `~${m.subsEtaDays}d` : m.subsEtaDays <= 365 ? `~${Math.round(m.subsEtaDays / 30)}mo` : `~${Math.round(m.subsEtaDays / 365)}y`)
    : (ch.subs >= 1000 ? '✓' : '?');

  return `
    <div class="ytv-cs-header">
      ${ch.thumb ? `<img class="ytv-cs-thumb" src="${escapeHtml(ch.thumb)}" alt="">` : ''}
      <div class="ytv-cs-meta">
        <div class="ytv-cs-name">${escapeHtml(ch.name)}</div>
        <div class="ytv-cs-sub">${fmtNum(ch.subs)} ${t('subs', 'subs')}</div>
      </div>
      ${sparkSvg}
    </div>
    <div class="ytv-cs-sub">${t('Datos guardados a', 'Saved data as of')} ${escapeHtml(d.dataQuality?.metricsAsOf?.slice(0,10) || '—')} · ${t('Actualidad sin confirmar', 'Freshness unconfirmed')}</div>

    <div class="ytv-cs-grid">
      <div class="ytv-cs-cell">
        <div class="ytv-cs-cell-val">${fmtNum(ch.subs)}</div>
        <div class="ytv-cs-cell-label">${t('Suscriptores', 'Subscribers')}</div>
        <div class="ytv-cs-cell-delta">7d: ${d.dataQuality?.growth7dAvailable ? delta(g.subs7d) : '—'} · 30d: ${d.dataQuality?.growth30dAvailable ? delta(g.subs30d) : '—'}</div>
      </div>
      <div class="ytv-cs-cell">
        <div class="ytv-cs-cell-val">${fmtNum(ch.totalViews)}</div>
        <div class="ytv-cs-cell-label">${t('Vistas', 'Views')}</div>
        <div class="ytv-cs-cell-delta">7d: ${d.dataQuality?.growth7dAvailable ? delta(g.views7d) : '—'} · 30d: ${d.dataQuality?.growth30dAvailable ? delta(g.views30d) : '—'}</div>
      </div>
      <div class="ytv-cs-cell">
        <div class="ytv-cs-cell-val">${ch.videoCount}</div>
        <div class="ytv-cs-cell-label">${t('Vídeos', 'Videos')}</div>
      </div>
    </div>

    <div class="ytv-cs-monetization">
      <div class="ytv-cs-mon-title">${t('Estimación histórica · no acredita monetización', 'Historical estimate · does not establish monetization')}</div>
      <div class="ytv-cs-mon-row">
        <span class="ytv-cs-mon-label">${t('Subs', 'Subs')} ${fmtNum(ch.subs)}/1K</span>
        <div class="ytv-cs-bar"><div class="ytv-cs-bar-fill" style="width:${m.subsPct}%"></div></div>
        <span class="ytv-cs-mon-pct">${m.subsPct}%</span>
      </div>
      <div class="ytv-cs-mon-row">
        <span class="ytv-cs-mon-label">${t('Horas estimadas', 'Estimated hours')} ${fmtNum(m.estWatchHours)}/4K</span>
        <div class="ytv-cs-bar"><div class="ytv-cs-bar-fill ytv-cs-bar-yellow" style="width:${m.watchPct}%"></div></div>
        <span class="ytv-cs-mon-pct">${m.watchPct}%</span>
      </div>
      <div class="ytv-cs-mon-eta">
        ${ch.subs >= 1000 ? `✅ ${t('Umbral orientativo de subs alcanzado', 'Indicative subscriber threshold reached')}` : `⏳ ETA ${t('subs', 'subs')}: <b>${etaText}</b>`}
      </div>
    </div>
    <a class="ytv-cta-link" href="${webHref(`https://ytubviral.com/dashboard?utm_source=extension&utm_medium=studio`)}" target="_blank">${t('Ver dashboard completo →', 'View full dashboard →')}</a>
  `;
}

function renderDailyIdeasMini(data) {
  if(!dailyIdeasViewCurrent(data)||!data.ideas)return '';
  const top = data.ideas.slice(0, 3);
  return `
    <div class="ytv-cs-ideas">
      <div class="ytv-cs-ideas-title">💡 ${t('Ideas guardadas', 'Stored ideas')}</div>
      ${top.map((idea) => {
        const title = t(idea.title_es, idea.title_en) || '';
        const topic = encodeURIComponent(title);
        return `<div class="ytv-cs-idea-item">
          <span>${escapeHtml(title)}</span>
          <a href="${webHref(`https://ytubviral.com/generate?topic=${topic}&utm_source=extension&utm_medium=ideas`)}" target="_blank">${t('Desarrollar →', 'Develop →')}</a>
        </div>`;
      }).join('')}
    </div>
  `;
}


// ============================================================
// YouTube Studio: SEO scores + Optimize buttons (v1.4.0)
// ============================================================

function getStudioVideoId() {
  // studio.youtube.com/video/{videoId}/edit
  const m = location.pathname.match(/\/video\/([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

function isStudioVideoList() {
  // studio.youtube.com/channel/{channelId}/videos
  return location.hostname === 'studio.youtube.com' && /\/videos/.test(location.pathname);
}

function isStudioVideoEdit() {
  return location.hostname === 'studio.youtube.com' && !!getStudioVideoId();
}

// ── Studio v2 helpers ──────────────────────────────────────────────

function getStudioTitle(scope = document) {
  const el = scope.querySelector(SELECTORS.studio.titleField);
  return el ? el.textContent.trim() : '';
}

function getStudioDescription(scope = document) {
  const el = scope.querySelector(SELECTORS.studio.descField);
  return el ? el.textContent.trim() : '';
}

function getStudioTags(scope = document) {
  const chips = scope.querySelectorAll(SELECTORS.studio.tagChips);
  return Array.from(chips).map(c => c.textContent.trim()).filter(Boolean);
}

// A score belongs to one native Studio document, metadata selection and view.
const studioSeoDisplays=new Map(),studioSeoReceipts=new WeakMap();let studioSeoSessionRevision=0;
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(Object.hasOwn(changes,'ytv_token')||Object.hasOwn(changes,'ytv_lang'))){studioSeoSessionRevision++;for(const own of studioSeoDisplays.values())own.retire();}});
for(const event of ['yt-navigate-finish','input','change'])document.addEventListener(event,()=>{for(const own of studioSeoDisplays.values())if(!own.scope())own.retire();});
function paintStudioSeoLive(bodyEl,data){const own=data&&studioSeoReceipts.get(data);if(!own||own.bodyEl!==bodyEl||!own.closed)return false;try{own.check();bodyEl.innerHTML=renderStudioScore(data.score,data.checks,data.titleLength);own.nodes.push(...bodyEl.children);return true;}catch{return false;}}
function createStudioSeoLiveUpdate(scope,panel,bodyEl){
 let revision=0,active=null;
 return{
  invalidate(){revision++;active?.retire();},
  async run(){
   const ownRevision=revision,sessionRevision=studioSeoSessionRevision,language=_lang,href=location.href,titleEl=scope.querySelector(SELECTORS.studio.titleField),descEl=scope.querySelector(SELECTORS.studio.descField),chips=Array.from(scope.querySelectorAll(SELECTORS.studio.tagChips));
   const input=Object.freeze({title:getStudioTitle(scope),description:getStudioDescription(scope),tags:Object.freeze(getStudioTags(scope))});if(!input.title&&!input.description)return;
   const coherent=()=>{const now=Array.from(scope.querySelectorAll(SELECTORS.studio.tagChips));return revision===ownRevision&&sessionRevision===studioSeoSessionRevision&&location.href===href&&_lang===language&&scope.isConnected!==false&&panel.isConnected&&panel.contains(bodyEl)&&scope.querySelector(SELECTORS.studio.titleField)===titleEl&&scope.querySelector(SELECTORS.studio.descField)===descEl&&now.length===chips.length&&now.every((x,i)=>x===chips[i])&&getStudioTitle(scope)===input.title&&getStudioDescription(scope)===input.description&&JSON.stringify(getStudioTags(scope))===JSON.stringify(input.tags);};
   if(active&&!active.retired&&!active.closed&&active.scope())return active.wait;
   active?.retire();const old=studioSeoDisplays.get(bodyEl);if(old&&old!==active)old.retire();
   const own={bodyEl,viewRef:crypto.randomUUID(),revision:ownRevision,startedAt:Date.now(),deadline:performance.now()+30000,expiresAt:Date.now()+30000,closed:false,retired:false,nodes:[]};active=own;studioSeoDisplays.set(bodyEl,own);
   let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
   own.scope=()=>studioSeoDisplays.get(bodyEl)===own&&coherent();
   own.retire=()=>{if(!own.retired){own.retired=true;void sendMsg({type:'SEO_LIVE_RETIRE',viewRef:own.viewRef}).catch(()=>{});clearTimeout(own.timer);own.observer?.disconnect();for(const n of own.nodes)n.remove();rejectWait(Error('seo_live_unconfirmed'));}};
   own.check=()=>{if(own.retired||!own.scope()||performance.now()>=own.deadline||Date.now()<own.startedAt||Date.now()>=own.expiresAt){own.retire();throw Error('seo_live_unconfirmed');}};
   own.timer=setTimeout(own.retire,30000);own.observer=new MutationObserver(()=>{if(!own.scope())own.retire();});own.observer.observe(document.body,{childList:true,subtree:true,characterData:true});
   own.wait=(async()=>{try{
    own.check();const data=await Promise.race([sendMsg({type:'SEO_LIVE',...input,lang:language,viewRef:own.viewRef}),stopped]);own.check();
    if(!data||data.error||data.viewRef!==own.viewRef||!data.readRef||data.language!==language||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>own.startedAt+30000||data.titleLength!==input.title.length||!Number.isSafeInteger(data.score)||!Array.isArray(data.checks))throw Error('seo_live_unconfirmed');
    const result=Object.freeze({...data,checks:Object.freeze(data.checks.map(x=>Object.freeze({...x})))});own.expiresAt=Math.min(own.expiresAt,data.expiresAt);own.check();
    const ack=await Promise.race([sendMsg({type:'SEO_LIVE_ACK',readRef:data.readRef,viewRef:own.viewRef}),stopped]);own.check();if(!ack||ack.closed!==true||ack.readRef!==data.readRef||ack.viewRef!==own.viewRef)throw Error('seo_live_unconfirmed');
    own.closed=true;studioSeoReceipts.set(result,own);if(!paintStudioSeoLive(bodyEl,result))throw Error('seo_live_unconfirmed');clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),own.expiresAt-Date.now())));return result;
   }catch{own.retire();return undefined;}})();return own.wait;
  },
 };
}

function setStudioField(selector, text) {
  const el = document.querySelector(selector);
  if (!el) return false;
  el.focus();
  document.execCommand('selectAll', false, null);
  document.execCommand('insertText', false, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

const STUDIO_CHECK_LABELS = {
  title_length: () => t('Largo título', 'Title length'),
  title_number: () => t('Números', 'Numbers'),
  title_caps: () => t('No ALL CAPS', 'No ALL CAPS'),
  title_emoji: () => 'Emoji',
  title_power: () => t('Palabra poder', 'Power word'),
  desc_length: () => t('Descripción larga', 'Long description'),
  desc_links: () => 'Links',
  desc_timestamps: () => 'Timestamps',
  desc_hashtags: () => 'Hashtags',
  desc_cta: () => 'CTA',
  tags_count: () => t('5-20 tags', '5-20 tags'),
  tags_long: () => t('Tags largos', 'Long-tail tags'),
};

function renderStudioChecks(checks) {
  return (checks || []).map(c => {
    const icon = c.available===false ? '❔' : c.ok ? '✅' : '❌';
    const labelFn = STUDIO_CHECK_LABELS[c.key];
    const label = labelFn ? labelFn() : c.key;
    return `<span class="ytv-sc-check-pill ${c.available===false?'':c.ok?'ytv-sc-check-pass':'ytv-sc-check-fail'}">${icon} ${escapeHtml(label)}${c.available===false?' · '+t('sin confirmar','unconfirmed'):''}</span>`;
  }).join('');
}

// P7 — SERP preview: cómo se vería este vídeo en un resultado de búsqueda de YouTube,
// actualizado mientras se escribe. vidIQ lo tiene en Studio; nosotros lo montamos con datos
// que YA tenemos (el SCORECARD inicial) + la miniatura pública del vídeo — sin petición extra.
// Solo en el editor de vídeos publicados (no en el diálogo de subida: la miniatura del CDN
// de i.ytimg.com no existe todavía para un vídeo sin publicar).
function renderSerpPreview(videoId, title, channelTitle, views, ageDays) {
  const thumbUrl = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
  return `
    <div class="ytv-serp">
      <div class="ytv-serp-label">${t('Así se verá en la búsqueda', "How it'll look in search")}</div>
      <div class="ytv-serp-row">
        <img class="ytv-serp-thumb" src="${thumbUrl}" alt="" onerror="this.style.visibility='hidden'">
        <div class="ytv-serp-meta">
          <div class="ytv-serp-title" id="ytv-serp-title">${escapeHtml(title)}</div>
          <div class="ytv-serp-sub">${escapeHtml(channelTitle || '')}${channelTitle ? ' · ' : ''}${views===null?'—':fmtNum(views)} ${t('vistas', 'views')} · ${fmtAge(ageDays, ageDays * 24)}</div>
        </div>
      </div>
    </div>
  `;
}

function renderStudioScore(score, checks, titleLen) {
  const color = score===null?'#777':scoreColor(score);
  const titleLenColor = titleLen >= 30 && titleLen <= 70 ? '#22c55e' : titleLen > 70 ? '#ef4444' : '#eab308';
  return `
    <div class="ytv-studio-score-row">
      <div class="ytv-seo-ring" style="--score-color: ${color}; --score-pct: ${score===null?0:score}">
        <span class="ytv-seo-num">${score===null?'—':score}</span>
      </div>
      <div class="ytv-seo-info">
        <div class="ytv-seo-title">${t('Puntuación SEO', 'SEO Score')}</div>
        <div class="ytv-seo-sub">${score===null?t('Sin confirmar','Unconfirmed'):score >= 70 ? t('Buen SEO', 'Good SEO') : score >= 40 ? t('SEO mejorable', 'Needs work') : t('SEO débil', 'Weak SEO')}</div>
      </div>
      <span class="ytv-studio-char-count" style="color:${titleLenColor}">${titleLen} ${t('caracteres', 'chars')}</span>
    </div>
    <div class="ytv-sc-checks-grid">${renderStudioChecks(checks)}</div>
  `;
}

// ── Shared AI button wiring (v2.5.0 — B1 of the 2026-07-03 code review) ────────────────
// injectStudioEditor and injectStudioUploadPanel used to each carry their own ~60-line copy
// of the "generate titles" / "generate tags" logic. Both now call these two functions;
// the editor additionally wires a "generate description" button the upload dialog doesn't have.

// Mensaje/CTA por cada código de error que puede devolver AB_CREATE — el
// content script necesita el código crudo (no traducido) precisamente para
// poder pintar una tarjeta distinta por caso (pro_required es el momento de
// conversión de la release, el resto son estados normales de uso).
function renderAbTestOutcome(err, limit) {
  const code = err?.message || '';
  if (code === 'ab_creation_unconfirmed') return renderError(t('El test no está confirmado. No se repetirá automáticamente.','The test is unconfirmed. It will not be repeated automatically.'));
  if (code === 'pro_required') {
    return `<div class="ytv-ab-upsell">
      <strong>${t('La rotación automática A/B es Pro', 'Automatic A/B rotation is Pro')}</strong>
      <p>${t('Ni vidIQ la tiene — YTubViral rota tus dos títulos y te dice cuál gana con datos reales.', "Not even vidIQ has this — YTubViral rotates your two titles and tells you which one wins with real data.")}</p>
      <a href="${webHref(`https://ytubviral.com/pricing?utm_source=extension&utm_medium=abtest`)}" target="_blank" class="ytv-btn ytv-btn-sm ytv-btn-red">${t('Ver planes →', 'See plans →')}</a>
    </div>`;
  }
  // renderError() escapa el mensaje (por diseño, para no inyectar HTML de
  // fuentes externas) — estos 3 casos necesitan un link real, así que se
  // construyen aparte con la misma clase visual .ytv-error.
  if (code === 'active_test_exists') {
    return `<div class="ytv-error">⚠ ${t('Este vídeo ya tiene un test activo. ', 'This video already has an active test. ')}<a href="${webHref(`https://ytubviral.com/ab-test?utm_source=extension&utm_medium=abtest`)}" target="_blank">${t('Verlo →', 'View it →')}</a></div>`;
  }
  if (code === 'max_active_tests') {
    const limitTxt = limit ? t(`(límite de tu plan: ${limit})`, `(your plan's limit: ${limit})`) : '';
    return `<div class="ytv-error">⚠ ${t(`Has alcanzado el límite de tests activos ${limitTxt}. `, `You've reached your active test limit ${limitTxt}. `)}<a href="${webHref(`https://ytubviral.com/ab-test?utm_source=extension&utm_medium=abtest`)}" target="_blank">${t('Gestionar →', 'Manage →')}</a></div>`;
  }
  if (code === 'youtube_not_connected' || code === 'youtube_reconnect_required') {
    return `<div class="ytv-error">⚠ ${t('Conecta (o reconecta) tu canal de YouTube en YTubViral. ', 'Connect (or reconnect) your YouTube channel on YTubViral. ')}<a href="${webHref(`https://ytubviral.com/dashboard?utm_source=extension&utm_medium=abtest`)}" target="_blank">${t('Ir al dashboard →', 'Go to dashboard →')}</a></div>`;
  }
  return renderError(code || t('Error al crear el test', 'Error creating the test'));
}

const abCreateViewDisplays=new Map(),abCreateViewReceipts=new WeakMap();let abCreateViewRevision=0;
function retireAbCreateViews(){abCreateViewRevision++;for(const own of [...abCreateViewDisplays.values()])own.retire();}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,'ytv_token'))retireAbCreateViews();});
document.addEventListener('yt-navigate-finish',retireAbCreateViews);
function abCreateViewCurrent(result){const own=result&&abCreateViewReceipts.get(result);if(!own||own.data!==result)return false;try{own.check();return true;}catch{return false;}}
function renderAbCreated(result){
 if(!abCreateViewCurrent(result)||result.outcome!=='created')return '';
 return `<div class="ytv-ab-success">✓ ${t('Test creado. ','Test created. ')}<a href="${webHref(`https://ytubviral.com/ab-test?utm_source=extension&utm_medium=abtest`)}" target="_blank">${t('Verlo →','View it →')}</a></div>`;
}
async function createAbView(button,owner,input,extraCheck=()=>true){
 if(!button||!owner)return;
 const previous=abCreateViewDisplays.get(owner);if(previous&&!previous.closed){if(previous.snapshot===JSON.stringify(input)&&previous.scope())return previous.wait;return;}
 previous?.retire();
 const own={button,owner,snapshot:JSON.stringify(input),href:location.href,revision:abCreateViewRevision,viewRef:crypto.randomUUID(),startedAt:Date.now(),deadline:performance.now()+60000,retired:false,closed:false,nodes:[],observer:null,data:null};
 if(abCreateViewDisplays.size>=32)return;abCreateViewDisplays.set(owner,own);
 let rejectWait;const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 own.scope=()=>owner.isConnected&&button.isConnected&&location.href===own.href&&own.revision===abCreateViewRevision&&abCreateViewDisplays.get(owner)===own&&extraCheck();
 own.retire=()=>{if(!own.retired){own.retired=true;rejectWait(Error('ab_creation_unconfirmed'));}clearTimeout(own.timer);own.observer?.disconnect();for(const node of own.nodes.splice(0))if(node.isConnected&&owner.contains(node))node.remove();if(!owner.isConnected||own.revision!==abCreateViewRevision||location.href!==own.href)if(abCreateViewDisplays.get(owner)===own)abCreateViewDisplays.delete(owner);};
 own.check=()=>{if(!own.scope()||own.retired||performance.now()>=own.deadline||Date.now()<own.startedAt||own.data&&own.data.expiresAt<=Date.now()){own.retire();throw Error('ab_creation_unconfirmed');}};
 const paint=html=>{owner.innerHTML='<div class="ytv-ab-original">'+html+'</div>';const node=owner.querySelector('.ytv-ab-original');if(node&&owner.contains(node))own.nodes.push(node);};
 own.timer=setTimeout(own.retire,60000);own.observer=new MutationObserver(()=>{try{own.check();}catch{}});own.observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});button.disabled=true;owner.innerHTML=renderLoading(t('Creando test...','Creating test...'));
 const producer=(async()=>{
  try{
   own.check();const data=await Promise.race([sendMsg({type:'AB_CREATE',...input,viewRef:own.viewRef}),stopped]);own.check();
   const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
   if(!data||data.viewRef!==own.viewRef||!uuid(data.key)||data.videoId!==input.videoId||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>Date.now()+60000||!['created','rejected'].includes(data.outcome))throw Error('ab_creation_unconfirmed');
   if(data.outcome==='created'&&(!data.test||data.test.videoId!==input.videoId||data.test.variantA!==input.variantA||data.test.variantB!==input.variantB||data.test.hoursPerVariant!==(input.hoursPerVariant??48)||data.test.status!=='variant_a'||typeof data.test.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(data.test.id)||typeof data.test.startedAt!=='string'||!Number.isFinite(Date.parse(data.test.startedAt))||new Date(data.test.startedAt).toISOString()!==data.test.startedAt||Date.parse(data.test.startedAt)<own.startedAt||Date.parse(data.test.startedAt)>Date.now()))throw Error('ab_creation_unconfirmed');
   if(data.outcome==='rejected'&&(!['pro_required','active_test_exists','max_active_tests','youtube_not_connected','video_not_found','invalid_input','invalid_operation_key','not_logged_in'].includes(data.code)||data.code==='max_active_tests'&&(!Number.isSafeInteger(data.limit)||data.limit<1||data.limit>10)))throw Error('ab_creation_unconfirmed');
   own.data=data;own.check();
   const ack=await Promise.race([sendMsg({type:'AB_CREATE_ACK',key:data.key,viewRef:own.viewRef}),stopped]);own.check();
   if(!ack||ack.key!==data.key||ack.viewRef!==own.viewRef||ack.closed!==true)throw Error('ab_creation_unconfirmed');
   const result=Object.freeze({...data,...(data.test?{test:Object.freeze({...data.test})}:{})});own.data=result;own.closed=true;abCreateViewReceipts.set(result,own);own.check();
   paint(result.outcome==='created'?renderAbCreated(result):renderAbTestOutcome({message:result.code},result.limit));
   if (result.code === 'pro_required' && typeof extensionUpgradeTracking !== 'undefined') {
     extensionUpgradeTracking.observe(owner.querySelector('.ytv-ab-upsell a'), 'ab-test');
   }
   if(result.outcome==='rejected')button.disabled=false;
   clearTimeout(own.timer);own.timer=setTimeout(own.retire,Math.max(1,Math.min(own.deadline-performance.now(),result.expiresAt-Date.now())));return result;
  }catch{own.retire();if(own.scope())paint(renderAbTestOutcome({message:'ab_creation_unconfirmed'}));}
 })();own.wait=producer;return producer;
}

// No isPro parameter any more: generation is not Pro-gated (Free has a monthly quota, same as
// the web) and the A/B button is decided by `videoId`, not by plan — its own Pro check happens
// server-side and is rendered by renderAbTestOutcome. The server enforces the quota and returns
// quota_free / quota_pro, which renderError turns into the right card.
function wireGenTitlesButton(btn, aiResults, titleFieldSelector, videoId) {
  btn.addEventListener('click', async () => {
    const title = getStudioTitle();
    if (!title) { aiResults.innerHTML = renderError(t('Escribe un título primero', 'Write a title first')); return; }
    aiResults.innerHTML = renderLoading(t('Generando títulos...', 'Generating titles...'));
    try {
      const data=await generateForView(aiResults,{template:'title',inputs:{tema:title,tono:'engaging',duracion:'10'}},()=>btn.isConnected&&getStudioTitle()===title&&(!videoId||getStudioVideoId()===videoId));
      if(data.outcome==='rejected'){paintGeneration(aiResults,data,renderError(data.code));return;}const text=data.content;
      const titles = text.split('\n').filter(l => l.trim()).slice(0, 5).map(l => l.replace(/^\d+[\.\)]\s*/, '').trim());
      // Botón "A/B" solo en el editor de vídeos ya publicados (videoId presente) —
      // en el diálogo de subida el vídeo aún no existe públicamente, no se puede testear.
      paintGeneration(aiResults,data,titles.map((tt, i) =>
        `<div class="ytv-studio-suggest">
          <span>${escapeHtml(tt)}</span>
          <button class="ytv-btn ytv-btn-sm ytv-btn-red ytv-btn-use" data-text="${escapeHtml(tt)}">${t('Usar', 'Use')}</button>
          ${videoId ? `<button class="ytv-btn ytv-btn-sm ytv-btn-dark ytv-btn-ab" data-idx="${i}">A/B</button>` : ''}
        </div>
        ${videoId ? `<div class="ytv-ab-result" id="ytv-ab-result-${i}"></div>` : ''}`
      ).join(''));
      if(!generationViewCurrent(data))return;aiResults.querySelectorAll('.ytv-btn-use').forEach(useBtn => {
        useBtn.addEventListener('click', () => {
          if(!generationViewCurrent(data)||!aiResults.contains(useBtn))return;
          setStudioField(titleFieldSelector, useBtn.dataset.text);
          btn.dispatchEvent(new CustomEvent('ytv-field-applied'));
        });
      });
      if (videoId) {
        aiResults.querySelectorAll('.ytv-btn-ab').forEach(abBtn => {
          abBtn.addEventListener('click', async () => {
            if(!generationViewCurrent(data)||!aiResults.contains(abBtn))return;
            const idx = abBtn.dataset.idx;
            const resultEl = aiResults.querySelector(`#ytv-ab-result-${idx}`);
            const variantB = titles[idx];
            // variantA = título actual del campo AHORA (no cacheado — el usuario
            // puede haberlo editado desde que se generaron las sugerencias).
            const variantA = getStudioTitle();
            await createAbView(abBtn,resultEl,{videoId,variantA,variantB},()=>aiResults.isConnected&&getStudioVideoId()===videoId&&getStudioTitle()===variantA);
          });
        });
      }
    } catch (e) { aiResults.innerHTML = renderError(e.message); }
  });
}

function wireGenTagsButton(btn, aiResults) {
  btn.addEventListener('click', async () => {
    const title = getStudioTitle();
    if (!title) { aiResults.innerHTML = renderError(t('Escribe un título primero', 'Write a title first')); return; }
    aiResults.innerHTML = renderLoading(t('Buscando keywords...', 'Searching keywords...'));
    try {
      let data = await sendMsg({ type: 'KEYWORDS', keyword: title });
      let kws = (data.relatedKeywords || data.keywords || data.results || []).slice(0, 15);
      // If no results with full title, retry with first 4 words (more generic)
      if (kws.length === 0) {
        const shortKw = title.split(/\s+/).slice(0, 4).join(' ');
        if (shortKw !== title) {
          data = await sendMsg({ type: 'KEYWORDS', keyword: shortKw });
          kws = (data.relatedKeywords || data.keywords || data.results || []).slice(0, 15);
        }
      }
      if (kws.length === 0) { aiResults.innerHTML = renderError(t('No se encontraron keywords', 'No keywords found')); return; }
      aiResults.innerHTML = `<div class="ytv-studio-suggest">${kws.map(k => {
        const kw = typeof k === 'string' ? k : (k.keyword || k.text || '');
        return `<span class="ytv-studio-tag-pill" data-tag="${escapeHtml(kw)}">${escapeHtml(kw)} <b>+</b></span>`;
      }).join('')}</div>`;
      aiResults.querySelectorAll('.ytv-studio-tag-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          // Copy tag to clipboard as fallback (Studio tags input is complex)
          navigator.clipboard.writeText(pill.dataset.tag).then(() => {
            pill.style.opacity = '0.5';
            pill.innerHTML = `${escapeHtml(pill.dataset.tag)} ✓`;
          });
        });
      });
    } catch (e) { aiResults.innerHTML = renderError(e.message); }
  });
}

function wireGenDescButton(btn, aiResults, descFieldSelector) {
  btn.addEventListener('click', async () => {
    const title = getStudioTitle();
    if (!title) { aiResults.innerHTML = renderError(t('Escribe un título primero', 'Write a title first')); return; }
    aiResults.innerHTML = renderLoading(t('Generando descripción...', 'Generating description...'));
    try {
      const data=await generateForView(aiResults,{template:'description',inputs:{tema:title,duracion:'10',keywords:''}},()=>btn.isConnected&&getStudioTitle()===title);
      if(data.outcome==='rejected'){paintGeneration(aiResults,data,renderError(data.code));return;}const text=data.content;
      paintGeneration(aiResults,data, `<div class="ytv-studio-suggest"><div class="ytv-studio-desc-preview">${escapeHtml(text).replace(/\n/g, '<br>')}</div><button class="ytv-btn ytv-btn-sm ytv-btn-red" id="ytv-studio-use-desc">${t('📋 Insertar descripción', '📋 Insert description')}</button></div>`);
      if(!generationViewCurrent(data))return;aiResults.querySelector('#ytv-studio-use-desc').addEventListener('click', () => {
        if(!generationViewCurrent(data))return;
        setStudioField(descFieldSelector, text);
        btn.dispatchEvent(new CustomEvent('ytv-field-applied'));
      });
    } catch (e) { aiResults.innerHTML = renderError(e.message); }
  });
}

// ── Studio Editor v2 ──────────────────────────────────────────────

async function injectStudioEditor() {
  try {
    const videoId = getStudioVideoId();
    if (!videoId) return;

    const container = await waitForEl(SELECTORS.studio.metadataEditor, 8000);
    if (document.getElementById('ytv-studio-scorecard')) return;

    // No GET_USER round-trip here any more: nothing in this panel depends on the plan
    // (generation is quota-based, the A/B button is gated server-side).
    const panel = document.createElement('div');
    panel.id = 'ytv-studio-scorecard';
    panel.className = 'ytv-panel ytv-studio-panel';
    panel.innerHTML = `
      <div class="ytv-header">
        <span class="ytv-logo">YTubViral</span>
        <span class="ytv-badge">SEO Live</span>
      </div>
      <div class="ytv-body">
        ${renderLoading(t('Analizando SEO...', 'Analyzing SEO...'))}
      </div>
      <div id="ytv-studio-serp"></div>
      <div id="ytv-studio-besttime"></div>
      <div class="ytv-studio-ai-section">
        <div class="ytv-studio-ai-buttons">
          <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-studio-gen-titles">✨ ${t('Generar títulos', 'Generate titles')}</button>
          <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-studio-gen-desc">📝 ${t('Generar descripción', 'Generate description')}</button>
          <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-studio-gen-tags">🏷️ ${t('Sugerir tags', 'Suggest tags')}</button>
          <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-studio-gen-thumb">🎨 ${t('Generar miniatura', 'Generate thumbnail')}</button>
        </div>
        <div id="ytv-studio-ai-results"></div>
      </div>
      <div class="ytv-sc-actions" style="margin-top:8px">
        <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-studio-ab-btn">🆚 ${t('Crear test A/B', 'Create A/B test')}</button>
        <a href="${webHref(`https://ytubviral.com/optimize?v=${videoId}&utm_source=extension&utm_medium=studio`)}" target="_blank" class="ytv-btn ytv-btn-red ytv-btn-sm">⚡ ${t('Optimizar en YTubViral', 'Optimize on YTubViral')}</a>
      </div>
      <div id="ytv-studio-ab-form"></div>
    `;

    container.parentElement.insertBefore(panel, container);

    const bodyEl = panel.querySelector('.ytv-body');
    const aiResults = panel.querySelector('#ytv-studio-ai-results');
    const serpEl = panel.querySelector('#ytv-studio-serp');

    // ─ Initial score from SCORECARD (YouTube API data) ─
    await renderStudioScorecardSnapshot(videoId,panel,bodyEl,serpEl);

    // ─ P7: botón "🆚 Crear test A/B" siempre visible — antes el A/B solo aparecía
    // pegado a una sugerencia de título tras pulsar "Generar títulos" (fácil de no ver
    // nunca). Ahora es una acción propia: variante A = título actual, variante B = la
    // que escriba el creador. Mismo mensaje AB_CREATE y mismas tarjetas de error/éxito.
    const abBtn = panel.querySelector('#ytv-studio-ab-btn');
    const abFormEl = panel.querySelector('#ytv-studio-ab-form');
    abBtn.addEventListener('click', () => {
      if (abFormEl.innerHTML) { abFormEl.innerHTML = ''; return; }
      const currentTitle = getStudioTitle();
      abFormEl.innerHTML = `
        <div class="ytv-studio-ab-inline">
          <div class="ytv-hint">${t('Variante A (título actual)', 'Variant A (current title)')}</div>
          <div class="ytv-studio-ab-a">${escapeHtml(currentTitle || '')}</div>
          <input type="text" id="ytv-studio-ab-b" class="ytv-studio-ab-input" maxlength="100" placeholder="${t('Escribe la variante B...', 'Type variant B...')}">
          <button class="ytv-btn ytv-btn-sm ytv-btn-red" id="ytv-studio-ab-submit">${t('Crear test', 'Create test')}</button>
          <div id="ytv-studio-ab-result"></div>
        </div>
      `;
      const submitBtn = abFormEl.querySelector('#ytv-studio-ab-submit');
      const bInput = abFormEl.querySelector('#ytv-studio-ab-b');
      const resultEl = abFormEl.querySelector('#ytv-studio-ab-result');
      bInput.focus();
      submitBtn.addEventListener('click', async () => {
        const variantB = bInput.value.trim();
        const variantA = getStudioTitle(); // fresco, no cacheado
        if (!variantB || variantB.length < 5) { resultEl.innerHTML = renderError(t('Escribe una variante B (mín. 5 caracteres)', 'Type a variant B (min. 5 chars)')); return; }
        await createAbView(submitBtn,resultEl,{videoId,variantA,variantB},()=>panel.isConnected&&getStudioVideoId()===videoId&&getStudioTitle()===variantA&&bInput.value.trim()===variantB);
      });
    });

    // ─ Best Time hint (v2.5.0 Tier 1 #3) — non-blocking, appears once resolved ─
    void loadBestTimeView(panel.querySelector('#ytv-studio-besttime'),true,()=>panel.isConnected&&getStudioVideoId()===videoId);

    // ─ Live SEO: observe title/description edits ─
    const liveUpdate=createStudioSeoLiveUpdate(document,panel,bodyEl);
    let liveTimer = null;
    function scheduleLiveUpdate() {
      retireScorecardOwner(panel);
      liveUpdate.invalidate();
      // SERP title: instantáneo, sin red (solo texto que ya tenemos en el DOM) — no
      // hace falta esperar el debounce de 1.5s que sí protege la llamada a SEO_LIVE.
      const serpTitleEl = panel.querySelector('#ytv-serp-title');
      if (serpTitleEl) { const liveTitle = getStudioTitle(); if (liveTitle) serpTitleEl.textContent = liveTitle; }
      if (liveTimer) clearTimeout(liveTimer);
      liveTimer=setTimeout(()=>liveUpdate.run(),1500);
    }

    // Observe title and description contenteditable fields
    const observeField = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return;
      const obs = new MutationObserver(scheduleLiveUpdate);
      obs.observe(el, { childList: true, subtree: true, characterData: true });
      el.addEventListener('input', scheduleLiveUpdate);
    };
    observeField(SELECTORS.studio.titleField);
    observeField(SELECTORS.studio.descField);
    observeField('ytcp-chip-bar');

    // ─ P7: deep-link al generador de miniaturas (Ideogram) con el título ya rellenado.
    // No genera nada dentro de la extensión — el tool completo (estilos, competidores,
    // CTR analyzer) vive en la web; esto solo evita que el creador tenga que retitular
    // a mano al llegar allí.
    const btnThumb = panel.querySelector('#ytv-studio-gen-thumb');
    btnThumb.addEventListener('click', () => {
      const tema = getStudioTitle() || '';
      const url = webHref(`https://ytubviral.com/generate?template=thumbnail&topic=${encodeURIComponent(tema)}&utm_source=extension&utm_medium=studio`);
      window.open(url, '_blank');
    });

    // ─ AI Buttons (shared wiring — B1) ─
    const btnTitles = panel.querySelector('#ytv-studio-gen-titles');
    const btnDesc = panel.querySelector('#ytv-studio-gen-desc');
    const btnTags = panel.querySelector('#ytv-studio-gen-tags');
    btnTitles.addEventListener('ytv-field-applied', scheduleLiveUpdate);
    btnDesc.addEventListener('ytv-field-applied', scheduleLiveUpdate);
    wireGenTitlesButton(btnTitles, aiResults, SELECTORS.studio.titleField, videoId);
    wireGenDescButton(btnDesc, aiResults, SELECTORS.studio.descField);
    wireGenTagsButton(btnTags, aiResults);

  } catch (e) {
    console.log('[YTubViral] Studio editor:', e.message);
  }
}

// ── Studio UPLOAD dialog (C3 #1) ──────────────────────────────────────
// The upload dialog reuses the same metadata editor component as the editor (#title-textarea,
// #description-textarea), so the same getStudioTitle/Description/Tags + SEO_LIVE work. We just
// detect the modal and inject a live SEO panel — the highest-intent moment (before publishing).

let uploadDialogObserver = null;

// B3 (code review 2026-07-03): esto vigilaba document.body/subtree para
// siempre, sin desconectar nunca — un callback disparándose en CADA mutación
// del DOM de Studio (que re-renderiza listas constantemente) de por vida.
// Fix: desconectar en cuanto se detecta el diálogo, y re-armar solo cuando se
// cierra (se reutiliza el mismo patrón de sondeo que ya usa
// injectStudioUploadPanel para detectar el editor de metadatos).
function watchStudioUpload() {
  if (location.hostname !== 'studio.youtube.com') return;
  if (uploadDialogObserver) return; // already watching this session
  uploadDialogObserver = new MutationObserver(() => {
    const dialog = document.querySelector(SELECTORS.studio.uploadDialog);
    if (dialog && !document.getElementById('ytv-studio-upload-scorecard')) {
      uploadDialogObserver.disconnect();
      uploadDialogObserver = null;
      injectStudioUploadPanel(dialog);
      watchDialogClose(dialog);
    }
  });
  uploadDialogObserver.observe(document.body, { childList: true, subtree: true });
}

// Sondeo ligero (1/s) mientras el diálogo está montado — mucho más barato que
// el observer de subtree — y re-arma watchStudioUpload() al cerrarse, para
// que un segundo "Subir vídeos" sin navegación (sin SPA nav) se siga detectando.
function watchDialogClose(dialog) {
  const interval = setInterval(() => {
    if (document.body.contains(dialog)) return;
    clearInterval(interval);
    watchStudioUpload();
  }, 1000);
}

async function injectStudioUploadPanel(dialog) {
  try {
    if (document.getElementById('ytv-studio-upload-scorecard')) return;

    // The details step (with the metadata editor) renders a moment after the dialog opens.
    let anchor = null;
    for (let i = 0; i < 20 && !anchor; i++) {
      if (!document.body.contains(dialog)) return; // dialog closed
      anchor = dialog.querySelector('ytcp-video-metadata-editor') || dialog.querySelector('#title-textarea');
      if (!anchor) await new Promise(r => setTimeout(r, 500));
    }
    if (!anchor || document.getElementById('ytv-studio-upload-scorecard')) return;

    // No GET_USER round-trip here any more: nothing in this panel depends on the plan
    // (generation is quota-based, the A/B button is gated server-side).
    const panel = document.createElement('div');
    panel.id = 'ytv-studio-upload-scorecard';
    panel.className = 'ytv-panel ytv-studio-panel';
    panel.innerHTML = `
      <div class="ytv-header">
        <span class="ytv-logo">YTubViral</span>
        <span class="ytv-badge">SEO Live</span>
      </div>
      <div class="ytv-body">${renderLoading(t('Escribe el título para ver tu SEO Score...', 'Type a title to see your SEO score...'))}</div>
      <div id="ytv-up-besttime"></div>
      <div class="ytv-studio-ai-section">
        <div class="ytv-studio-ai-buttons">
          <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-up-gen-titles">✨ ${t('Generar títulos', 'Generate titles')}</button>
          <button class="ytv-btn ytv-btn-dark ytv-btn-sm" id="ytv-up-gen-tags">🏷️ ${t('Sugerir tags', 'Suggest tags')}</button>
        </div>
        <div id="ytv-up-ai-results"></div>
      </div>
    `;
    (anchor.parentElement || dialog).insertBefore(panel, anchor);

    const bodyEl = panel.querySelector('.ytv-body');
    const aiResults = panel.querySelector('#ytv-up-ai-results');

    // ─ Best Time hint (v2.5.0 Tier 1 #3) ─
    void loadBestTimeView(panel.querySelector('#ytv-up-besttime'),true,()=>panel.isConnected&&dialog.isConnected);

    const liveUpdate=createStudioSeoLiveUpdate(dialog,panel,bodyEl);
    let liveTimer=null;
    function runLive(){return liveUpdate.run();}
    function scheduleLiveUpdate(){liveUpdate.invalidate();if(liveTimer)clearTimeout(liveTimer);liveTimer=setTimeout(runLive,1500);}

    const observeField = (selector) => {
      const el = dialog.querySelector(selector);
      if (!el) return;
      const obs = new MutationObserver(scheduleLiveUpdate);
      obs.observe(el, { childList: true, subtree: true, characterData: true });
      el.addEventListener('input', scheduleLiveUpdate);
    };
    observeField(SELECTORS.studio.titleField);
    observeField(SELECTORS.studio.descField);
    observeField('ytcp-chip-bar');
    runLive(); // title may be prefilled from the filename

    // ─ AI Buttons (shared wiring — B1) ─
    const btnTitles = panel.querySelector('#ytv-up-gen-titles');
    const btnTags = panel.querySelector('#ytv-up-gen-tags');
    btnTitles.addEventListener('ytv-field-applied', scheduleLiveUpdate);
    wireGenTitlesButton(btnTitles, aiResults, SELECTORS.studio.titleField);
    wireGenTagsButton(btnTags, aiResults);

  } catch (e) {
    console.log('[YTubViral] Studio upload:', e.message);
  }
}

async function injectStudioVideoList() {
  try {
    if (!isStudioVideoList()) return;

    // Wait for video rows to appear
    await waitForEl(SELECTORS.studio.videoRows, 8000);

    // Find all video links in Studio — they contain /video/{id}
    const rows = document.querySelectorAll(SELECTORS.studio.videoRows);
    if (!rows.length) return;

    // Don't inject twice
    if (document.querySelector('.ytv-studio-badge')) return;

    const videoIds = [];
    const cellMap = new Map();   // videoId -> the checkbox cell, to anchor the badge in
    const rowMap = new Map();

    rows.forEach(row => {
      const titleA = row.querySelector(SELECTORS.studio.videoRowTitle);
      if (!titleA) return;
      const m = titleA.href.match(/\/video\/([a-zA-Z0-9_-]{11})/);
      if (!m || cellMap.has(m[1])) return;
      const cell = row.querySelector(SELECTORS.studio.videoRowCheckCell);
      if (!cell) return;
      videoIds.push(m[1]);
      cellMap.set(m[1], cell);
      rowMap.set(m[1], row);
    });

    // Placeholders appear together; the background serializes distinct native operations.
    // Each view keeps its own row, session and deadline even while waiting in that queue.
    const toFetch = videoIds.slice(0, 10);
    const badgeFor = new Map();

    toFetch.forEach(vid => {
      const cell = cellMap.get(vid);
      if (!cell) return;
      const badge = document.createElement('div');
      badge.className = 'ytv-studio-badge';
      badge.innerHTML = `<span class="ytv-spinner-sm"></span>`;
      cell.appendChild(badge); // absolute, under the checkbox (CSS); cell overflow is visible
      badgeFor.set(vid, badge);
    });

    await Promise.allSettled(toFetch.map(async vid => {
      const badge = badgeFor.get(vid);
      if (!badge) return;
      await renderStudioScorecardBadge(vid,badge,cellMap.get(vid),rowMap.get(vid));
    }));

    // Safety net: kill any badge still showing a spinner (a row we created a placeholder
    // for but never resolved — e.g. a duplicate id, or a row that fell outside toFetch).
    badgeFor.forEach(b => {
      if (b.querySelector('.ytv-spinner-sm')) b.remove();
    });
  } catch (e) {
    console.log('[YTubViral] Studio video list:', e.message);
  }
}

// ============================================================
// Velocity Badges (Homepage + Search)
// ============================================================

const vphCache = new Map();
const batchViewReceipts = new WeakMap();
let batchViewRevision = 0, badgeBatchOriginal = null;
function readVphCache(id) {
 const data=vphCache.get(id),own=data&&batchViewReceipts.get(data);
 if(!own||own.revision!==batchViewRevision||own.href!==location.href||own.expiresAt<=Date.now()||performance.now()>=own.deadline)return null;
 return data;
}
function retireBatchViews() {
 if (typeof extensionComparator !== 'undefined') extensionComparator.reset();
 document.querySelectorAll('[data-offer-moment="video_batch"]').forEach(node=>node.remove());
 batchViewRevision++;badgeBatchOriginal?.retire();vphCache.clear();hideHoverCard();
 document.querySelectorAll('[data-extension-quota="video-batch"]').forEach(node=>node.remove());
 document.querySelectorAll('.ytv-thumb-badge').forEach(node=>node.remove());
}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,'ytv_token'))retireBatchViews();});
document.addEventListener('yt-navigate-finish',retireBatchViews);
async function readBadgeBatches(videoIds) {
 if(badgeBatchOriginal)throw Error('No se pudo confirmar el lote anterior.');
 const ids=Object.freeze([...new Set(videoIds)]);
 if(!ids.length||ids.length>500||ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(id)))throw Error('Datos de vídeo incorrectos.');
 const original={},revision=batchViewRevision,href=location.href,deadline=performance.now()+60000;badgeBatchOriginal=original;
 let retired=false,rejectWait;
 const stopped=new Promise((_,reject)=>{rejectWait=reject;});void stopped.catch(()=>{});
 original.retire=()=>{if(!retired){retired=true;rejectWait(Error('No se pudo confirmar el lote.'));}};
 const check=()=>{if(performance.now()>=deadline||revision!==batchViewRevision||href!==location.href||badgeBatchOriginal!==original)original.retire();if(retired)throw Error('No se pudo confirmar el lote.');};
 const timer=setTimeout(original.retire,60000);
 const producer=(async()=>{
  for(let start=0;start<ids.length;start+=50){
   check();const requested=ids.slice(start,start+50),nativeMessage=sendMsg({type:'VIDEO_BATCH',videoIds:requested});original.message=nativeMessage;
   const data=await nativeMessage;check();
   if(!data||JSON.stringify(data.requestedVideoIds)!==JSON.stringify(requested)||!Array.isArray(data.videos)||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.dataQuality?.freshness!=='unconfirmed')throw Error('No se pudo confirmar el lote.');
   if(data.extensionQuota&&typeof extensionUpgradeCard!=='undefined'){
    const panel=document.querySelector('ytd-search #contents, ytd-browse #contents, #secondary-inner, ytd-app');
    if(panel){
      panel.querySelector('[data-extension-quota="video-batch"]')?.remove();
      extensionUpgradeCard.mount(panel,data.extensionQuota,'video-batch',uiLanguage,sendMsg);
    }
   }
   for(const value of data.videos){
    check();if(!requested.includes(value.videoId)||data.expiresAt<=Date.now())throw Error('No se pudo confirmar el lote.');
    const copy=Object.freeze({...value,...(data.basicOnly===true?{basicOnly:true}:{})}),own={revision,href,deadline,expiresAt:data.expiresAt};batchViewReceipts.set(copy,own);vphCache.set(copy.videoId,copy);
    setTimeout(()=>{if(vphCache.get(copy.videoId)===copy){vphCache.delete(copy.videoId);if(typeof extensionComparator !== 'undefined') extensionComparator.expire(copy.videoId);document.querySelectorAll('.ytv-thumb-badge').forEach(node=>node.remove());hideHoverCard();}},Math.max(1,Math.min(55000,data.expiresAt-Date.now())));
   }
   if (typeof extensionValueOffer !== 'undefined' && data.mode === 'authenticated') {
     // YouTube keeps inactive routes mounted. Only insert into the current results.
     const onScreen = node => {
       const rect = node.getBoundingClientRect();
       return rect.width > 0 && rect.top >= 0 && rect.top < window.innerHeight;
     };
     const rows = document.querySelectorAll(SELECTORS.yt.thumbSelector);
     const anchor = Array.from(rows).find(row => onScreen(row) && requested.includes(extractVideoIdFromThumb(row)));
     const visible = () => !document.hidden && revision === batchViewRevision && href === location.href
       && data.expiresAt > Date.now() && onScreen(anchor);
     if (anchor) void extensionValueOffer.mount(anchor, data, uiLanguage, visible, sendMsg, 'video_batch');
   }
   while(vphCache.size>500)vphCache.delete(vphCache.keys().next().value);
  }
 })();
 void producer.finally(()=>{if(badgeBatchOriginal===original)badgeBatchOriginal=null;}).catch(()=>{});
 try{await Promise.race([producer,stopped]);}finally{retired=true;clearTimeout(timer);}
}

let badgeObserver = null;
let badgeIO = null; // IntersectionObserver — kept in module scope so it can be disconnected on each
                    // navigation (previously a new IO leaked on every SPA navigation)

function extractVideoIdFromThumb(el) {
  // New YouTube DOM: div with class content-id-{videoId}
  const lockup = el.querySelector('div[class*="content-id-"]') || el.closest('div[class*="content-id-"]');
  if (lockup) {
    const m = lockup.className.match(/content-id-([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
  }
  // Old DOM: a[href*="watch?v="]
  const link = el.closest('a[href*="watch?v="]') || el.querySelector('a[href*="watch?v="]');
  if (!link) return null;
  const m = link.href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

function renderVphBadge(vph) {
  const hot = vph !== null && vph >= 1000;
  const cls = hot ? 'ytv-thumb-badge ytv-thumb-hot' : 'ytv-thumb-badge';
  const label = vph === null ? '—' : vph >= 1000 ? fmtNum(Math.round(vph)) : vph.toFixed(1);
  return `<div class="${cls}">${hot ? '🔥 ' : ''}${label} ${t('VPH media','Avg VPH')}</div>`;
}

async function processBadgeBatch(videoIds) {
 const ids=[...new Set(videoIds)].filter(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id));
 const toFetch=ids.filter(id=>!readVphCache(id));
 if(toFetch.length){try{await readBadgeBatches(toFetch);}catch(err){console.log('[YTV] VIDEO_BATCH error:',err.message);}}
  // Apply badges to thumbnails
  ids.forEach(id => {
    const cached = readVphCache(id);
    if (!cached) return;
    // Find thumbnail containers — support both old (ytd-thumbnail) and new (yt-lockup-view-model) YouTube DOM
    const containers = new Set();
    // New DOM: find the thumbnail <a> inside div.content-id-{videoId}
    document.querySelectorAll(`div.content-id-${CSS.escape(id)}`).forEach(el => {
      const thumbLink = el.querySelector('a[href*="watch"]');
      if (thumbLink) containers.add(thumbLink);
      else containers.add(el);
    });
    // Old DOM: ytd-thumbnail with a[href*="watch?v={id}"]
    document.querySelectorAll(`ytd-thumbnail a[href*="watch?v=${id}"]`).forEach(link => {
      const thumb = link.closest('ytd-thumbnail');
      if (thumb) containers.add(thumb);
    });
    // Fallback: any a[href*="watch?v={id}"] → closest renderer
    if (containers.size === 0) {
      document.querySelectorAll(`a[href*="watch?v=${id}"]`).forEach(link => {
        const parent = link.closest('ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer');
        if (parent) containers.add(parent);
      });
    }
    containers.forEach(thumb => {
      if(!thumb.isConnected||extractVideoIdFromThumb(thumb)!==id)return;
      wireThumbHoverCard(thumb, id); // wired once even if the badge itself was already there
      if (typeof extensionComparator !== 'undefined') extensionComparator.attach(thumb, id);
      if (thumb.querySelector('.ytv-thumb-badge')) return;
      thumb.style.position = 'relative';
      const badge = document.createElement('div');
      badge.innerHTML = renderVphBadge(cached.vph);
      thumb.appendChild(badge.firstElementChild);
    });
  });
}

// ── Hover stats card (P3 of the vidIQ teardown, 2026-09) ────────────────────────────
// Reuses the exact data VIDEO_BATCH already fetched for the VPH badge — hovering a thumbnail
// never fires a request of its own. `position:fixed` + appended to body (not to the thumbnail)
// so nothing in YouTube's own DOM can clip it, same lesson learned the hard way in Studio.

let hoverCardTimer = null;
let hoverCardEl = null;

function hideHoverCard() {
  if (hoverCardTimer) { clearTimeout(hoverCardTimer); hoverCardTimer = null; }
  if (hoverCardEl) { hoverCardEl.remove(); hoverCardEl = null; }
}

function renderHoverCard(d) {
  const engColor = d.engagement >= 5 ? '#22c55e' : d.engagement >= 2 ? '#eab308' : '#ef4444';
  const vphStr = d.vph === null ? '—' : d.vph >= 1000 ? fmtNum(Math.round(d.vph)) : d.vph.toFixed(1);
  return `
    <div class="ytv-hover-title">${escapeHtml(d.title || '')}</div>
    <div class="ytv-hover-grid">
      <div><b>${d.views===null?'—':fmtNum(d.views)}</b><span>${t('Vistas', 'Views')}</span></div>
      <div><b>${d.likes===null?'—':fmtNum(d.likes)}</b><span>${t('Me gusta', 'Likes')}</span></div>
      <div><b>${d.comments===null?'—':fmtNum(d.comments)}</b><span>${t('Coment.', 'Comments')}</span></div>
      <div><b style="color:${engColor}">${d.engagement===null?'—':d.engagement+'%'}</b><span>${t('Interacción', 'Engagement')}</span></div>
      <div><b>${d.subscribers != null ? fmtNum(d.subscribers) : '—'}</b><span>${t('Subs canal', 'Ch. subs')}</span></div>
      <div><b>${fmtAge(d.ageDays, d.ageHours || d.ageDays * 24)}</b><span>${t('Edad', 'Age')}</span></div>
    </div>
    <div class="ytv-hover-vph">⚡ ${vphStr} ${t('VPH media','Avg VPH')}${d.channelTitle ? ' · ' + escapeHtml(d.channelTitle) : ''}</div>
    <div class="ytv-hint">${d.observedAt ? t('Guardado el ', 'Saved on ') + escapeHtml(d.observedAt.slice(0,10)) + ' UTC' : t('Media de vida del vídeo. Actualidad sin confirmar.', 'Lifetime average. Freshness unconfirmed.')}</div>
  `;
}

function showHoverCard(thumb, d) {
  hideHoverCard();
  if (d.basicOnly) return;
  const rect = thumb.getBoundingClientRect();
  const card = document.createElement('div');
  card.className = 'ytv-hover-card';
  card.innerHTML = renderHoverCard(d);
  document.body.appendChild(card);
  // Measure after appending, then flip above/left if it would run off-screen.
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let top = rect.bottom + 6;
  let left = rect.left;
  if (top + ch > window.innerHeight) top = Math.max(4, rect.top - ch - 6);
  if (left + cw > window.innerWidth) left = Math.max(4, window.innerWidth - cw - 4);
  card.style.top = `${top}px`;
  card.style.left = `${left}px`;
  hoverCardEl = card;
}

function wireThumbHoverCard(thumb, videoId) {
  if (thumb.dataset.ytvHoverWired === videoId) return;
  thumb.dataset.ytvHoverWired = videoId;
  thumb.addEventListener('mouseenter', () => {
    if (hoverCardTimer) clearTimeout(hoverCardTimer);
    hoverCardTimer = setTimeout(() => {
      const d = readVphCache(videoId); // re-read: may have been enriched since this listener was wired
      if (d && thumb.isConnected && extractVideoIdFromThumb(thumb)===videoId) showHoverCard(thumb, d);
    }, 250); // short delay so a fast scroll-by doesn't spam cards
  });
  thumb.addEventListener('mouseleave', hideHoverCard);
}

function injectVelocityBadges() {
  if (location.hostname === 'studio.youtube.com') return;
  // Clean up previous observers (both the mutation observer AND the IntersectionObserver —
  // the latter used to leak a new instance on every SPA navigation)
  if (badgeObserver) { badgeObserver.disconnect(); badgeObserver = null; }
  if (badgeIO) { badgeIO.disconnect(); badgeIO = null; }

  const selector = SELECTORS.yt.thumbSelector;
  let batchTimer = null;
  let pendingIds = new Set();

  function scheduleBatch() {
    if (batchTimer) clearTimeout(batchTimer);
    batchTimer = setTimeout(() => {
      const ids = [...pendingIds];
      pendingIds.clear();
      if (ids.length > 0) processBadgeBatch(ids);
    }, 500);
  }

  // Use IntersectionObserver for efficiency (module-scoped so it's disconnected on next nav)
  badgeIO = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const id = extractVideoIdFromThumb(entry.target);
      if (id && !readVphCache(id)) {
        pendingIds.add(id);
        scheduleBatch();
      } else if (id && readVphCache(id)) {
        // Already cached — inject badge directly
        processBadgeBatch([id]);
      }
    });
  }, { rootMargin: '200px' });

  // Observe existing items
  document.querySelectorAll(selector).forEach(el => badgeIO.observe(el));

  // Watch for new items (YouTube SPA dynamically loads content)
  badgeObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches?.(selector)) {
          badgeIO.observe(node);
        }
        node.querySelectorAll?.(selector)?.forEach(el => badgeIO.observe(el));
      }
    }
  });
  badgeObserver.observe(document.body, { childList: true, subtree: true });
}

// ============================================================
// Logged-out panel (win #1: show value without login)
// ============================================================

// v2.5.0 (Tier 1 #2 — A3 of the code review): this used to just report the title's length.
// Now it runs the same 0-100 heuristic scorer as the public /title-analyzer tool (client-side,
// zero API cost), so a visitor with no account gets a real score and concrete tips — the same
// "give value before signup" hook vidIQ uses. Keep this in sync with
// app/title-analyzer/TitleAnalyzerClient.tsx if that scoring ever changes; it's a deliberate,
// duplicated port (a content script can't import from the Next.js app).

const POWER_WORDS = [
  'how', 'why', 'best', 'easy', 'fast', 'free', 'new', 'now', 'secret', 'secrets',
  'proven', 'ultimate', 'simple', 'stop', 'never', 'always', 'avoid', 'mistake',
  'mistakes', 'truth', 'finally', 'instantly', 'guide', 'tips', 'hacks', 'hack',
  'tutorial', 'review', 'vs', 'before', 'after', 'worst', 'top', 'real', 'honest',
  'beginner', 'beginners', 'pro', 'expert', 'crazy', 'insane', 'shocking', 'huge',
  'cómo', 'como', 'por qué', 'porque', 'mejor', 'mejores', 'fácil', 'rápido',
  'gratis', 'nuevo', 'nueva', 'secreto', 'secretos', 'probado', 'definitivo',
  'sencillo', 'deja', 'nunca', 'siempre', 'evita', 'error', 'errores', 'verdad',
  'por fin', 'al instante', 'guía', 'trucos', 'truco', 'tutorial', 'reseña',
  'antes', 'después', 'peor', 'top', 'real', 'honesto', 'principiante',
  'principiantes', 'experto', 'increíble', 'brutal', 'rápida',
];

function analyzeTitleHeuristic(title) {
  const tt = title.trim();
  const chars = tt.length;
  const words = tt.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const lower = tt.toLowerCase();
  const checks = [];

  let lengthEarned = 5;
  let lengthTip = null;
  if (chars >= 40 && chars <= 70) {
    lengthEarned = 25;
  } else if ((chars >= 30 && chars < 40) || (chars > 70 && chars <= 85)) {
    lengthEarned = 15;
    lengthTip = chars < 40
      ? t('Algo corto. Apunta a 40-70 caracteres.', 'A bit short. Aim for 40-70 characters.')
      : t('Algo largo. YouTube corta el título en búsqueda.', 'A bit long. YouTube truncates it in search.');
  } else {
    lengthEarned = 5;
    lengthTip = chars < 30
      ? t('Demasiado corto. 40-70 caracteres rinde mejor.', 'Too short. 40-70 characters performs best.')
      : t('Demasiado largo. Se cortará en resultados.', 'Too long. It will get cut off in results.');
  }
  checks.push({ key: 'length', earned: lengthEarned, weight: 25, tip: lengthTip });

  const hasNumber = /\d/.test(tt);
  checks.push({ key: 'number', earned: hasNumber ? 15 : 0, weight: 15, tip: hasNumber ? null : t('Añade un número ("7 trucos", "2026") — sube el CTR.', 'Add a number ("7 tips", "2026") — boosts CTR.') });

  const powerHits = POWER_WORDS.filter(w => lower.includes(w)).length;
  const powerEarned = powerHits >= 2 ? 20 : powerHits === 1 ? 14 : 0;
  checks.push({ key: 'power', earned: powerEarned, weight: 20, tip: powerEarned === 20 ? null : t('Usa palabras gancho: cómo, mejor, fácil, secreto.', 'Use power words: how, best, easy, secret.') });

  const hasBrackets = /[\[\(].+[\]\)]/.test(tt);
  checks.push({ key: 'brackets', earned: hasBrackets ? 10 : 0, weight: 10, tip: hasBrackets ? null : t('Añadir [2026] o (Tutorial) sube el CTR.', 'Adding [2026] or (Tutorial) boosts CTR.') });

  let wcEarned = 0;
  if (wordCount >= 4 && wordCount <= 9) wcEarned = 10;
  else if (wordCount === 3 || (wordCount >= 10 && wordCount <= 12)) wcEarned = 5;
  checks.push({ key: 'words', earned: wcEarned, weight: 10, tip: wcEarned === 10 ? null : t('Lo ideal son 4-9 palabras.', 'Aim for 4-9 words.') });

  const capsWords = words.filter(w => w.length >= 3 && w === w.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(w)).length;
  let capsEarned = 10;
  if (capsWords === 1) capsEarned = 7; else if (capsWords >= 2) capsEarned = 0;
  checks.push({ key: 'caps', earned: capsEarned, weight: 10, tip: capsEarned === 10 ? null : t('Demasiadas MAYÚSCULAS parecen spam.', 'Too many ALL-CAPS words look spammy.') });

  const hasIntent = /(how to|how |why |what |cómo |como |por qué|qué |\?)/i.test(' ' + lower);
  checks.push({ key: 'intent', earned: hasIntent ? 10 : 0, weight: 10, tip: hasIntent ? null : t('Empezar con "Cómo" o una pregunta conecta con la búsqueda.', 'Starting with "How" or a question matches search intent.') });

  const score = Math.round(checks.reduce((s, c) => s + c.earned, 0));
  return { score, checks };
}

function renderLoggedOutScore(title) {
  const { score, checks } = analyzeTitleHeuristic(title);
  const color = scoreColor(score);
  const topTips = checks.filter(c => c.tip).slice(0, 2);
  return `
    <div style="display:flex;align-items:center;gap:10px">
      <div class="ytv-seo-ring" style="--score-color: ${color}; --score-pct: ${score}; width:44px; height:44px">
        <span class="ytv-seo-num" style="font-size:15px">${score}</span>
      </div>
      <div style="font-size:12px;line-height:1.3">
        <div style="font-weight:700">${t('Score del título', 'Title score')}</div>
        <div style="opacity:.75">${score >= 70 ? t('Fuerte', 'Strong') : score >= 40 ? t('Mejorable', 'Needs work') : t('Flojo', 'Weak')}</div>
      </div>
    </div>
    ${topTips.map(c => `<div style="font-size:12px;color:#f5a623;line-height:1.4;margin-top:6px">⚠ ${escapeHtml(c.tip)}</div>`).join('')}
  `;
}


// ============================================================
// Navigation (YouTube SPA)
// ============================================================

let lastUrl = location.href;
let navTimer = null;

async function onPageChange() {
  // v2.7: one persistent shell on document.body — mounted once, refreshed on nav.
  // No per-page panels to clean up, and no early return for logged-out users
  // (the shell + thumbnail badges give value at second 1, like vidIQ).
  mountShell();
  refreshShell();
  hideHoverCard(); // a hover card from the previous page would otherwise float over the new one

  // YouTube Studio — the inline SEO panel stays next to the metadata editor.
  if (location.hostname === 'studio.youtube.com') {
    watchStudioUpload(); // detect the upload dialog (opens without a URL change)
    if (isStudioVideoEdit()) {
      injectStudioEditor();
    } else if (isStudioVideoList()) {
      setTimeout(() => injectStudioVideoList(), 1500);
    }
    return;
  }

  if (typeof extensionGuide !== 'undefined') void extensionGuide.page();
  // Regular YouTube — thumbnail VPH badges (now work logged-out).
  const type = getPageType();
  if (type === 'video' || type === 'search' || type === 'channel' || type === 'home') {
    injectVelocityBadges();
  }
}

// SPA nav race: Studio's metadata editor mounts a moment after navigation, so the
// Studio SEO panel still needs the retry. The shell mounts synchronously on
// document.body, so nothing to retry for regular YouTube pages.
function expectedPanelId() {
  if (location.hostname === 'studio.youtube.com' && isStudioVideoEdit()) return 'ytv-studio-scorecard';
  return null;
}

function dispatchWithRetry(attempt = 0) {
  onPageChange();
  if (attempt >= 2) return;
  const id = expectedPanelId();
  const startedAt = location.href;
  setTimeout(() => {
    if (location.href !== startedAt) return; // navegó a otra página: su propio ciclo se encarga
    if (id && !document.getElementById(id)) dispatchWithRetry(attempt + 1);
  }, attempt === 0 ? 1500 : 2000);
}

function scheduleInit() {
  if (navTimer) clearTimeout(navTimer);
  navTimer = setTimeout(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      dispatchWithRetry();
    }
  }, 500);
}

chrome.storage.onChanged.addListener((changes, area) => {
  const accountLocaleChanged = changes.ytv_user?.oldValue?.lang !== changes.ytv_user?.newValue?.lang;
  if (area !== 'local' || (!changes.ytv_lang && !accountLocaleChanged)) return;
  const previous = uiLanguage;
  void initLang().then(() => {
    if (uiLanguage === previous) return;
    for (const tab of SHELL_TABS) {
      const button = shellEls()?.tabs?.querySelector(`[data-tab="${tab.id}"]`);
      if (button) button.textContent = t(tab.es, tab.en);
    }
    refreshShell();
  });
});

document.addEventListener('yt-navigate-finish', () => {
  lastUrl = ''; // force re-check
  scheduleInit();
});

window.addEventListener('popstate', () => {
  lastUrl = ''; // back/forward: forzar re-check aunque la href coincida con la última
  scheduleInit();
});

// Ensure critical CSS is present (manifest CSS can be lost on extension reload)
(function ensureCss() {
  const test = document.createElement('div');
  test.className = 'ytv-thumb-badge';
  test.style.position = 'fixed';
  test.style.visibility = 'hidden';
  document.body.appendChild(test);
  const w = test.getBoundingClientRect().width;
  document.body.removeChild(test);
  // If badge has no padding (CSS not loaded), inject critical styles
  if (w === 0) {
    const s = document.createElement('style');
    s.textContent = `
      .ytv-thumb-badge{position:absolute!important;bottom:6px!important;left:6px!important;background:rgba(0,0,0,.8)!important;color:#e5e7eb!important;font-size:10px!important;font-weight:700!important;padding:2px 6px!important;border-radius:4px!important;z-index:50!important;pointer-events:none!important;line-height:1.3!important;backdrop-filter:blur(4px)!important}
      .ytv-thumb-hot{background:rgba(220,38,38,.85)!important;color:#fff!important}
    `;
    document.head.appendChild(s);
  }
})();

// Initial load — mismo retry que la navegación (en carga directa/refresco el
// contenedor puede no estar listo cuando corre document_idle).
initLang().then(() => dispatchWithRetry());
