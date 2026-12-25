'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { setImmediate: flush } = require('node:timers/promises');

const source = name => fs.readFileSync(path.resolve(__dirname, '../../chrome-extension', name), 'utf8');

function dom() {
  const document = { createElement: tag => new Element(tag) };
  class Element {
    children = [];
    dataset = {};
    style = {};
    events = {};
    attributes = {};
    ownerDocument = document;
    constructor(tag) { this.tag = tag; }
    get isConnected() { return this.tag === 'root' || !!this.parent?.isConnected; }
    append(...children) { for (const child of children) { this.children.push(child); child.parent = this; } }
    insertBefore(child, before) {
      const index = this.children.indexOf(before);
      assert(index >= 0);
      child.parent = this;
      this.children.splice(index, 0, child);
    }
    remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, callback) { this.events[name] = callback; }
  }
  return document.createElement('root');
}

for (const active of [false, true]) {
  test('upgrade card consumes the server label only when active: ' + active, async () => {
    const root = dom();
    const upgrade = vm.runInNewContext(source('upgrade-card.js') + '\nextensionUpgradeCard');
    const messages = [];
    const monthlyLabel = 'Texto localizado del servidor';
    const card = upgrade.mount(root, { remainingDays: 0, blocked: true, trialEligible: true,
      resetsAt: '2027-01-01T00:00:00.000Z' }, 'daily-ideas', 'es', async msg => {
      messages.push(msg.type + ':' + msg.lang);
      return msg.type === 'GET_FOUNDER_OFFER' ? { active, monthlyLabel } : { opened: true };
    });
    await flush();
    assert.equal(card.children.some(child => child.textContent === monthlyLabel), active);
    const cta = card.children.find(child => child.tag === 'button');
    assert.equal(cta.textContent, 'Prueba Pro 7 días gratis, sin tarjeta');
    await cta.events.click();
    assert.deepEqual(messages, ['GET_FOUNDER_OFFER:es', 'QUOTA_CHECKOUT:es']);
  });
}

test('active offer opens Pro even before quota runs out', async () => {
  const root = dom();
  const upgrade = vm.runInNewContext(source('upgrade-card.js') + '\nextensionUpgradeCard');
  const quota = { remainingDays: 2, blocked: false, trialEligible: false, resetsAt: '2027-01-01T00:00:00.000Z' };
  const active = upgrade.mount(root, quota, 'video-batch', 'en', async () => ({ active: true, monthlyLabel: 'Founder price' }));
  const inactive = upgrade.mount(root, quota, 'video-batch', 'en', async () => ({ active: false }));
  await flush();
  assert(active.children.some(child => child.tag === 'button'));
  assert(!inactive.children.some(child => child.tag === 'button'));
});

test('exhausted Free users get the invitation only when enabled, even without founder seats', async () => {
  const root = dom();
  const events = [];
  const upgrade = vm.runInNewContext(source('upgrade-card.js') + '\nextensionUpgradeCard', {
    extensionUpgradeTracking: { record: (...args) => events.push(args) },
  });
  const quota = { remainingDays: 0, blocked: true, trialEligible: false, resetsAt: '2027-01-01T00:00:00.000Z' };
  const enabled = upgrade.mount(root, quota, 'video-batch', 'en', async () => ({ active: false, creatorReferralsEnabled: true }));
  const disabled = upgrade.mount(root, quota, 'video-batch', 'es', async () => ({ active: false, creatorReferralsEnabled: false }));
  await flush();
  const invite = enabled.children.find(child => child.tag === 'a');
  assert.equal(invite.href, 'https://ytubviral.com/dashboard?invite=1#invite-creator');
  assert.equal(invite.textContent, 'Or invite a creator and earn 6 extra days');
  invite.events.click();
  assert.deepEqual(events, [['invite_clicked', 'video-batch']]);
  assert(!disabled.children.some(child => child.tag === 'a'));
});

function reviewHarness({ enabled = true, legacy = false } = {}) {
  const id = 'a'.repeat(32);
  const sender = { id, url: 'chrome-extension://' + id + '/popup.html', documentId: 'popup_test' };
  let time = Date.UTC(2026, 11, 8);
  const state = { ytv_token: 'fixture-token', ytv_review_done: legacy };
  const context = {
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [time])); }
      static now() { return time; }
    },
    chrome: {
      runtime: { id, onMessage: { addListener() {} }, getURL: name => 'chrome-extension://' + id + '/' + name },
      storage: {
        onChanged: { addListener() {} },
        local: {
          get(names, callback) {
            const result = Object.fromEntries([names].flat().map(name => [name, state[name]]));
            if (callback) callback(result);
            return Promise.resolve(result);
          },
          async set(record) { Object.assign(state, record); },
        },
      },
    },
  };
  const script = source('background.js').replace('const REVIEW_PROMPT_ENABLED = true;', 'const REVIEW_PROMPT_ENABLED = ' + enabled + ';');
  const request = vm.runInNewContext(script + `
    let fixtureIdentity;
    getExtensionIdentity = async () => fixtureIdentity;
    ({
      request: getUserForView,
      signIn(id) {
        fixtureIdentity = id ? { id } : null;
        if (id) identityReadReceipts.set(fixtureIdentity, { revision: identityRevision, expiresAt: Infinity, token: 'fixture-token' });
      },
    });
  `, context);
  return {
    show: (caller = sender) => request.request({ reviewPrompt: true }, caller),
    signIn: request.signIn,
    nextDay() { time += 86_400_000; },
  };
}

test('review uses five distinct UTC days and is shown once across concurrent views and account switches', async () => {
  const h = reviewHarness();
  h.signIn(null);
  assert.equal(await h.show(), null);
  h.signIn('first');
  for (let day = 0; day < 4; day++) {
    for (let view = 0; view < 3; view++) assert.equal((await h.show()).reviewPrompt, undefined);
    h.nextDay();
  }
  assert.equal((await h.show({})).reviewPrompt, undefined, 'unknown sender does not count');
  const concurrent = await Promise.all([h.show(), h.show()]);
  assert.equal(concurrent.filter(user => user.reviewPrompt === true).length, 1);
  const notice = vm.runInNewContext(source('review-prompt.js') + '\nextensionReviewPrompt').mount(dom(), 'es');
  assert(notice.children[0].textContent.includes('Una reseña en la Chrome Web Store'));
  assert(notice.children[1].href.endsWith('/reviews'));
  assert.equal(notice.children[2].attributes['aria-label'], 'Cerrar');
  notice.children[2].events.click();
  assert.equal(notice.isConnected, false);
  h.nextDay();
  h.signIn('second');
  assert.equal((await h.show()).reviewPrompt, undefined);
  h.signIn('first');
  assert.equal((await h.show()).reviewPrompt, undefined);
});

for (const flags of [{ enabled: false }, { legacy: true }]) {
  test('review respects ' + JSON.stringify(flags), async () => {
    const h = reviewHarness(flags);
    h.signIn('fixture');
    for (let day = 0; day < 6; day++) {
      assert.equal((await h.show()).reviewPrompt, undefined);
      h.nextDay();
    }
  });
}
