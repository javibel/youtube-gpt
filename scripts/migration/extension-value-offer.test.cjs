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
const moment = 'seo_quick_wins';
const result = { mode: 'authenticated', isPro: false, score: 75 };
const week = 7 * 24 * 60 * 60_000;
const sender = { url: 'https://www.youtube.com/watch?v=abcdefghijk', tab: { id: 1 }, frameId: 0, documentId: 'test_document' };
const founder = 'Precio Fundador: 4,99€/mes para siempre';

function harness() {
  const store = {}, events = [], messages = [];
  let time = Date.UTC(2026, 11, 11), identity, offerActive = true, worker;
  const chrome = { runtime: { onMessage: { addListener() {} } }, storage: {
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
          expiresAt: Infinity, trialEligible: user.trialEligible });
        return user;
      };
      apiFetch = mockApi;
      handleMessage;
    `, {
      chrome, URL, crypto: { randomUUID }, account: () => identity,
      Date: class extends Date { static now() { return time; } },
      async mockApi(url, options) {
        if (new URL(url).pathname === '/api/founder-offer') {
          return { res: { ok: true }, data: { active: offerActive, monthlyLabel: founder, seatsLeft: 19 } };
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
    events, messages, restart,
    move: ms => { time += ms; },
    inactive: () => { offerActive = false; },
    signIn(id, isPro = false, trialEligible = true) {
      identity = id ? { id, isPro, trialEligible } : null;
      store.ytv_user = identity;
      store.ytv_token = id ? (id === 'first' ? 'a' : 'b').repeat(64) : null;
    },
    async send(message, from = sender) {
      messages.push(message);
      return worker(message, from);
    },
  };
}

function panel(fixture, locale = 'es', catalogName = locale) {
  const doc = { createElement: tag => new Element(tag) };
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
    after(node) { this.parent.append(node); }
    remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
    setAttribute(name, value) { this[name] = value; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
  }
  const content = vm.runInNewContext(source('localization.js') + '\n' + source('value-offer.js') + `
    extensionLocale.activate(selection);
    extensionValueOffer;
  `, {
    URL, chrome: { i18n: { getUILanguage: () => 'en' } },
    selection: { locale, messages: Object.fromEntries(Object.entries(catalog(catalogName)).map(([key, value]) => [key, value.message])) },
  });
  const root = doc.createElement('root'), wins = doc.createElement('div');
  root.append(wins);
  return {
    show: (seo = result, visible = () => true, element = wins) => content.mount(element, seo, locale, visible, fixture.send),
    get card() { return root.children[1]; },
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
  await early.show();
  assert.equal(early.card, undefined);
  h.move(1);
  const second = panel(h);
  await second.show();
  assert.ok(second.card);
  second.card.children.find(node => node.tag === 'button').listeners.click();
  await flush();
  h.move(week);
  const stopped = panel(h);
  await stopped.show();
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
    assert.equal(link.href, 'https://ytubviral.com' + contract.valueOfferPath('/pricing', lang));
    assert.equal(link.textContent, catalog(locale).tryPro.message);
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
