'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { setImmediate: flush } = require('node:timers/promises');
const vm = require('node:vm');
const { load } = require('./route-harness.cjs');

const source = name => readFileSync(path.resolve(__dirname, '../../chrome-extension', name), 'utf8');
const catalog = locale => JSON.parse(source('_locales/' + locale + '/messages.json'));
const moment = 'seo_card';
const batch = { mode: 'authenticated', videos: [{ vph: 0 }] };
const daily = { channelConnected: true, batchState: 'available', ideas: [{ title_en: 'Example' }] };
const result = { mode: 'authenticated', isPro: false, score: 75 };
const week = 7 * 24 * 60 * 60_000;
const sender = { url: 'https://www.youtube.com/watch?v=abcdefghijk', tab: { id: 1 }, frameId: 0, documentId: 'test_document' };
const founder = 'Precio Fundador: 4,99€/mes para siempre';

function harness(options = {}) {
  const tabs = [], attempts = [], regularPrice = options.regularPrice;
  const store = {}, events = [], messages = [];
  let time = Date.UTC(2026, 11, 11), identity, offerActive = true, worker;
  const chrome = { tabs: { async create({ url }) { tabs.push(url); } }, runtime: { id: 'a'.repeat(32), getURL: name => 'chrome-extension://' + 'a'.repeat(32) + '/' + name, onMessage: { addListener() {} } }, storage: {
    onChanged: { addListener() {} },
    local: {
      get(keys, cb) {
        const row = Object.fromEntries([keys].flat().filter(key => Object.hasOwn(store, key)).map(key => [key, store[key]]));
        if (cb) cb(row);
        return Promise.resolve(row);
      },
      async set(row) { Object.assign(store, structuredClone(row)); },
    },
  } };
  function restart() {
    worker = vm.runInNewContext(source('background.js') + `
      getExtensionIdentity = async () => {
        const user = account();
        if (user) identityReadReceipts.set(user, { token: await getToken(), revision: identityRevision,
          expiresAt: Infinity, quota: options.quota, trialEligible: user.trialEligible });
        return user;
      };
      apiFetch = mockApi;
      handleMessage;
    `, {
      chrome, options, URL, crypto: { randomUUID }, account: () => identity,
      Date: class extends Date { static now() { return time; } },
      async mockApi(url, options) {
        if (new URL(url).pathname === '/api/founder-offer') {
          return { res: { ok: true }, data: { active: offerActive, monthlyLabel: founder, regularPrice, seatsLeft: 19 } };
        }
        if (new URL(url).pathname === '/api/stripe/checkout') {
          const body = JSON.parse(options.body);
          const checkout = require('./checkout-server.test.cjs').harness({ extension: true,
            state: { body, key: options.headers['Idempotency-Key'] } });
          const response = await checkout.original;
          attempts.push(checkout.row());
          return { res: response, data: await response.json() };
        }
        assert.equal(url, 'https://ytubviral.com/api/track');
        assert.equal(options.headers.Authorization, 'Bearer ' + store.ytv_token);
        events.push(JSON.parse(options.body));
        return { res: { ok: true } };
      },
    });
  }
  restart();
  return {
    events, messages, restart, store, tabs, attempts,
    move: ms => { time += ms; },
    inactive: () => { offerActive = false; },
    signIn(id, isPro = false, trialEligible = true) {
      identity = id ? { id, email: "own@example.invalid", isPro, trialEligible } : null;
      store.ytv_user = identity;
      store.ytv_token = id ? (id === 'first' ? 'a' : 'b').repeat(64) : null;
    },
    async send(message, from = sender) {
      messages.push(message);
      return worker(message, from);
    },
  };
}

function panel(fixture, locale = 'es', catalogName = locale, globals = {}) {
  const doc = { addEventListener() {}, removeEventListener() {}, createElement: tag => new Element(tag) };
  class Element {
    children = [];
    listeners = {};
    ownerDocument = doc;
    constructor(tag) { this.tag = tag; }
    get isConnected() { return this.tag === 'root' || Boolean(this.parent?.isConnected); }
    append(...children) { for (const child of children) { this.children.push(child); child.parent = this; } }
    insertBefore(child, before) {
      this.children.splice(this.children.indexOf(before), 0, child);
      child.parent = this;
    }
    before(node) { this.parent.insertBefore(node, this); }
    after(node) { this.parent.append(node); }
    remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
  }
  const content = vm.runInNewContext(source('localization.js') + '\n' + source('value-offer.js') + `
    extensionLocale.activate(selection);
    extensionValueOffer;
  `, {
    ...globals, URL, chrome: { i18n: { getUILanguage: () => 'en' } },
    selection: { locale, messages: Object.fromEntries(Object.entries(catalog(catalogName)).map(([key, value]) => [key, value.message])) },
  });
  const root = doc.createElement('root'), wins = doc.createElement('div');
  root.append(wins);
  return {
    plan: open => {
      content.planAction(wins, 'Audio', 'Mic test', locale, () => true, fixture.send, open);
      return wins.children;
    },
    show: (seo = result, visible = () => true, element = wins, context = moment) => content.mount(element, seo, locale, visible, fixture.send, context),
    get card() { return root.children.find(child => child.tag === 'section') ?? wins.children[0]; },
  };
}

test('only visible Quick Wins with a full SEO score and a verified Free account can show an offer', async () => {
  const h = harness();
  const view = panel(h);
  h.signIn('first');
  await view.show({ ...result, mode: 'public' });
  await view.show({ ...result, isPro: true });
  await view.show({ ...result, score: null });
  await view.show(result, () => false);
  await view.show(result, () => true, null);
  assert.equal(h.messages.length, 0);
  assert.equal(view.card, undefined);
  h.signIn(null);
  assert.equal(await h.send({ type: 'CLAIM_VALUE_OFFER', moment, lang: 'es' }), null);
  h.signIn('first', true);
  assert.equal(await h.send({ type: 'CLAIM_VALUE_OFFER', moment, lang: 'es' }), null);
  h.signIn('first');
  assert.equal(await h.send({ type: 'CLAIM_VALUE_OFFER', moment, lang: 'es' }, {}), null);
  await view.show();
  await flush();
  assert.ok(view.card);
});

test('one exposure across tabs every seven days, two distinct closes, and independent accounts', async () => {
  const h = harness();
  h.signIn('first');
  const tabs = [panel(h), panel(h)];
  await Promise.all(tabs.map(tab => tab.show()));
  await flush();
  assert.equal(tabs.filter(tab => tab.card).length, 1);
  const first = tabs.find(tab => tab.card);
  const card = first.card;
  card.children.find(node => node.tag === 'a').listeners.click();
  card.children.find(node => node.tag === 'button').listeners.click();
  await flush();
  assert.equal(first.card, undefined);
  assert.deepEqual(h.events.map(({ event, lang, moment }) => [event, lang, moment]), [
    ['value_offer_shown', 'es', moment], ['value_offer_clicked', 'es', moment], ['value_offer_dismissed', 'es', moment],
  ]);
  assert(h.events.every(event => event.source === 'extension' && event.ref === h.events[0].ref));
  // The same close cannot increment the counter twice.
  await h.send({ type: 'UPDATE_VALUE_OFFER', ...h.events[2] });
  h.restart();
  h.move(week - 1);
  const early = panel(h);
  await early.show(batch, undefined, undefined, 'video_batch');
  assert.equal(early.card, undefined);
  h.move(1);
  const second = panel(h);
  await second.show(daily, undefined, undefined, 'daily_ideas');
  assert.ok(second.card);
  second.card.children.find(node => node.tag === 'button').listeners.click();
  await flush();
  h.move(week);
  const stopped = panel(h);
  await stopped.show(batch, undefined, undefined, 'video_batch');
  assert.equal(stopped.card, undefined);
  assert.equal(h.events.filter(event => event.event === 'value_offer_dismissed').length, 2);
  h.signIn('second');
  const otherAccount = panel(h);
  await otherAccount.show();
  assert.ok(otherAccount.card);
});

test('a panel hidden before painting releases the reservation without recording an impression', async () => {
  const h = harness();
  h.signIn('first');
  const view = panel(h);
  let checks = 0;
  await view.show(result, () => ++checks === 1);
  assert.equal(view.card, undefined);
  assert.equal(h.events.length, 0);
  await view.show();
  assert.ok(view.card);
});

test('the seven locales get a localized CTA and canonical Pro URL, with Founder copy supplied by the server', async () => {
  const contract = load('lib/checkout-contract.ts');
  for (const lang of ['en', 'es', 'pt', 'hi', 'id', 'fr', 'de']) {
    const locale = lang === 'pt' ? 'pt_BR' : lang;
    const h = harness();
    h.signIn('first');
    const view = panel(h, lang, locale);
    await view.show();
    await flush();
    const link = view.card.children.find(node => node.tag === 'a');
    assert.equal(link.href, 'https://ytubviral.com' + contract.valueOfferPath('/pricing', lang, moment));
    assert.equal(view.card.children[0].textContent, catalog(locale).tryPro.message);
    assert.equal(link.textContent, catalog(locale).proStart.message);
    assert(view.card.children.some(node => node.textContent?.startsWith(catalog(locale).proTrial.message)));
    assert.equal(view.card.children.find(node => node.tag === 'button')['aria-label'], catalog(locale).valueOfferDismiss.message);
    assert(view.card.children.some(node => node.textContent === founder));
    assert(!view.card.children.some(node => node.textContent?.includes('19')));
  }
  const h = harness();
  h.signIn('first', false, false);
  h.inactive();
  const view = panel(h, 'en');
  await view.show();
  await flush();
  assert.equal(view.card.children.find(node => node.tag === 'a').textContent, 'See the Pro plan');
  assert(!view.card.children.some(node => node.textContent === founder));
});

test('only useful authenticated batches, quota notices and available ideas trigger a claim', async () => {
  const h = harness();
  h.signIn('first');
  const view = panel(h);
  for (const data of [{ ...batch, mode: 'public' }, { ...batch, videos: [{ vph: null }] }, { ...batch, videos: [] }])
    await view.show(data, undefined, undefined, 'video_batch');
  for (const data of [{ ...daily, ideas: [] }, { ...daily, batchState: 'pending' }, { ...daily, channelConnected: false }])
    await view.show(data, undefined, undefined, 'daily_ideas');
  assert.equal(h.messages.length, 0);
  await view.show({ ...batch, videos: [], extensionQuota: { remainingDays: 2 } }, undefined, undefined, 'video_batch');
  assert.ok(view.card);
});

test('2.16 dismissals survive the update and different moments compete for one slot', async () => {
  const h = harness();
  h.signIn('first');
  h.store['ytv_value_offer:seo_quick_wins:first'] = { dismissals: 2 };
  assert.equal(await panel(h).show(daily, undefined, undefined, 'daily_ideas'), undefined);
  h.signIn('second');
  const cards = await Promise.all([panel(h).show(), panel(h).show(batch, undefined, undefined, 'video_batch'),
    panel(h).show(daily, undefined, undefined, 'daily_ideas')]);
  assert.equal(cards.filter(Boolean).length, 1);
});

test('an offer seen before 2.20 announces the no-card trial once, only to eligible users who never closed one', async () => {
  const key = 'ytv_value_offer:seo_quick_wins:first', day = 24 * 60 * 60_000;
  const at = Date.UTC(2026, 11, 11) - day;
  const old = { ref: randomUUID(), lang: 'es', moment, at, dismissals: 0, shown: true, visible: true };
  const h = harness();
  h.signIn('first');
  h.store[key] = old;
  assert.ok(await panel(h).show());
  await flush();
  assert.equal(h.store[key].noCard, true);
  assert.equal(await panel(h).show(), undefined);

  for (const state of [{ ...old, dismissals: 1, dismissed: true }, { ...old, dismissals: 1 }]) {
    const closed = harness();
    closed.signIn('first');
    closed.store[key] = state;
    assert.equal(await panel(closed).show(), undefined);
    assert.deepEqual(closed.store[key], state);
  }

  const returning = harness();
  returning.signIn('first', false, false);
  returning.store[key] = old;
  assert.equal(await panel(returning).show(), undefined);
  assert.equal(returning.store[key].noCard, false);
  assert.equal(returning.store[key].at, at);
});

test('an offer that never reached the screen returns after a day, and one that did waits a week', async () => {
  const key = 'ytv_value_offer:seo_quick_wins:first', day = 24 * 60 * 60_000;
  const h = harness();
  h.signIn('first');
  assert.ok(await panel(h).show());
  await flush();
  h.move(day - 1);
  assert.equal(await panel(h).show(), undefined);
  h.move(1);
  assert.ok(await panel(h).show());
  await flush();
  h.store[key] = { ...h.store[key], visible: true };
  h.move(day);
  assert.equal(await panel(h).show(), undefined);
  h.move(week - day);
  assert.ok(await panel(h).show());
});

test('all moments carry localized copy, campaign, language and event attribution', async () => {
  const contract = load('lib/checkout-contract.ts');
  for (const locale of ['en','es','pt_BR','hi','id','fr','de']) {
    const lang = locale === 'pt_BR' ? 'pt' : locale;
    for (const [context, data, key] of [['seo_card', result, 'valueOfferSeo'], ['video_batch', batch, 'valueOfferBatch'], ['daily_ideas', daily, 'valueOfferIdeas']]) {
      const h = harness();
      h.signIn('first');
      const card = await panel(h, lang, locale).show(data, undefined, undefined, context);
      assert.equal(card.children[1].textContent, catalog(locale)[key].message);
      const link = card.children.find(node => node.tag === 'a');
      assert.equal(link.href, 'https://ytubviral.com' + contract.valueOfferPath('/pricing', lang, context));
      assert.equal(new URL(link.href).searchParams.get('utm_content'), context);
      link.listeners.click();
      card.children.find(node => node.tag === 'button').listeners.click();
      await flush();
      assert.deepEqual(h.events.map(e => e.event), ['value_offer_shown','value_offer_clicked','value_offer_dismissed']);
      assert(h.events.every(e => e.moment === context && e.lang === lang));
    }
  }
});

test('only ideas can claim in the existing popup and an abandoned reservation is temporary', async () => {
  const h = harness();
  h.signIn('first');
  const id = 'a'.repeat(32);
  const popup = { id, url: 'chrome-extension://' + id + '/popup.html', documentId: 'popup_test' };
  const claim = { type: 'CLAIM_VALUE_OFFER', moment: 'video_batch', lang: 'fr' };
  assert.equal(await h.send(claim, popup), null);
  const offer = await h.send({ ...claim, moment: 'daily_ideas' }, popup);
  assert.ok(offer.ref);
  assert.equal(await h.send(claim), null);
  h.move(60_000);
  assert.ok((await h.send(claim)).ref);
  assert.equal(h.events.length, 0);
});

test('the batch view attaches only to a visible thumbnail from the current request', async () => {
  const js = source('content.js');
  const current = { id: 'abcdefghijk', getBoundingClientRect: () => ({ top: 100, width: 120 }) };
  const unrelated = { ...current, id: 'other_video' };
  const calls = [];
  const start = vm.runInNewContext(js.slice(js.indexOf('const vphCache ='), js.indexOf('let badgeObserver =')) + '\nreadBadgeBatches', {
    performance, location: { href: 'https://www.youtube.com/' }, setTimeout() {}, clearTimeout() {},
    document: { addEventListener() {}, querySelectorAll: () => [unrelated, current] },
    chrome: { storage: { onChanged: { addListener() {} } } }, window: { innerHeight: 600 },
    SELECTORS: { yt: { thumbSelector: 'rows' } }, extractVideoIdFromThumb: node => node.id, uiLanguage: 'de',
    sendMsg: async ({videoIds}) => ({ mode: 'authenticated', requestedVideoIds: videoIds,
      videos: [{ videoId: current.id, vph: 10 }], expiresAt: Date.now() + 5000, dataQuality: { freshness: 'unconfirmed' } }),
    extensionValueOffer: { mount: (...args) => calls.push(args) },
  });
  await start([current.id]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], current);
  assert.equal(calls[0][2], 'de');
  assert.equal(calls[0][3](), true);
  assert.equal(calls[0][5], 'video_batch');
});

const popupId = 'a'.repeat(32);
const popupSender = { id: popupId, url: 'chrome-extension://' + popupId + '/popup.html', documentId: 'popup_test' };
const asPopup = h => ({ send: msg => h.send(msg, popupSender) });
const free = { id: 'own', isPro: false };

test('only identified Free can open popup repeatedly with real counters and without spending the weekly slot', async () => {
  const h = harness({ quota: { ideas: 0, videos: 11 } });
  const show = user => panel(asPopup(h)).show(user, undefined, undefined, 'popup');
  h.signIn('own', true);
  assert.equal(await show(free), undefined);
  h.signIn('own');
  assert.equal(await show({ isPro: false }), undefined);
  for (let i = 0; i < 2; i++) {
    const card = await show(free);
    assert(card.children.some(n => n.textContent?.includes('Ideas 0 · Métricas 11')));
    assert.equal(card.children.find(n => n.tag === 'a').textContent, 'Probar Pro');
  }
  assert(await panel(h).show());
});

test('each direct click traverses the authenticated route into checkout_attempts and records the original locale', async () => {
  for (const [context, data] of [['seo_card', result], ['daily_ideas', daily], ['video_batch', batch], ['popup', free], ['comparator', free]]) {
    const h = harness();
    h.signIn('own');
    const card = await panel(context === 'popup' ? asPopup(h) : h, 'de').show(data, undefined, undefined, context);
    await flush();
    assert(card.children.some(n => n.textContent?.includes(catalog('de').proRenew.message)));
    await card.children.find(n => n.tag === 'a').listeners.click({ preventDefault() {} });
    assert.equal(h.attempts[0]?.campaign, 'value_moment');
    assert.equal(h.attempts[0].moment, context);
    assert.equal(h.attempts[0].plan, 'monthly');
    assert.equal(new URL(h.tabs[0]).origin, 'https://checkout.stripe.com');
    assert.equal(h.events.at(-1).event, 'checkout_started_from_extension');
    assert.equal(h.events.at(-1).moment, context);
    assert.equal(h.events.at(-1).lang, 'de');
  }
});

test('expired identity or a mismatched receipt falls back to attributed pricing', async () => {
  for (const logout of [true, false]) {
    const h = harness();
    h.signIn('first');
    const card = await panel(h).show();
    await flush();
    if (logout) h.signIn(null);
    const link = card.children.find(n => n.tag === 'a');
    await link.listeners.click({ preventDefault() {} });
    assert.deepEqual(h.tabs, [link.href]);
    assert(!h.events.some(e => e.event === 'checkout_started_from_extension'));
  }
});

test('Coach gets an editable draft only for Pro, Free sees a labeled example and respects prior claims', async () => {
  const h = harness();
  let draft;
  const plan = async () => {
    const [button, preview] = panel(h).plan(value => { draft = value; });
    await button.listeners.click();
    return preview;
  };
  h.signIn('own', true);
  await plan();
  assert.match(draft, /título, gancho, estructura y miniatura.*\nAudio\nMic test/);
  h.signIn('own');
  draft = null;
  const first = await plan();
  assert.match(first.textContent, /^Ejemplo/);
  assert.equal(first.children[0].tag, 'section');
  const next = await plan();
  assert.equal(next.children[0].textContent, 'Abrir Pro en el popup');
  assert.equal(draft, null);
});

test('visibility requires a continuous second at 50 percent and fires once', async () => {
  const h = harness();
  h.signIn('own');
  let notify, tick, stopped = false;
  await panel(h, 'es', 'es', {
    IntersectionObserver: class {
      constructor(fn, opts) { notify = ratio => fn([{ intersectionRatio: ratio }]); assert.equal(opts.threshold, 0.5); }
      observe() {} disconnect() { stopped = true; } takeRecords() { return []; }
    },
    setTimeout(fn, ms) { assert.equal(ms, 1000); tick = fn; }, clearTimeout() { tick = null; },
  }).show();
  notify(0.5);
  assert(tick);
  notify(0.49);
  assert.equal(tick, null);
  await flush();
  assert.deepEqual(h.events.map(e => e.event), ['value_offer_shown']);
  notify(0.5);
  tick();
  await flush();
  assert(stopped);
  assert.deepEqual(h.events.map(e => e.event), ['value_offer_shown', 'value_offer_visible']);
});

test('inactive Founder uses standard server price without trial for a returning customer', async () => {
  const h = harness({ regularPrice: '9,99€' });
  h.signIn('own', false, false);
  h.inactive();
  const card = await panel(h).show();
  const copy = card.children.map(n => n.textContent).join(' ');
  assert.match(copy, /9,99€\/mes/);
  assert.doesNotMatch(copy, /Fundador|gratis/);
  assert.match(copy, /Renovación mensual automática/);
  await flush();
  await card.children.find(n => n.tag === 'a').listeners.click({ preventDefault() {} });
  assert.equal(h.attempts[0].moment, 'seo_card');
});
