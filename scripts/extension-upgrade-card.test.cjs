'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../chrome-extension/upgrade-card.js'), 'utf8');

function popup(connected = true) {
  const card = vm.runInNewContext(source + '\n' + 'extensionUpgradeCard');
  const doc = { createElement: tag => ({
    tag, children: [], dataset: {}, listeners: {},
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(event, callback) { this.listeners[event] = callback; },
    setAttribute() {},
  }) };
  const container = { ...doc.createElement('div'), ownerDocument: doc, isConnected: connected };
  return { card, container };
}

const quota = { blocked: true, remainingDays: 0, resetsAt: '2027-01-01T00:00:00.000Z', trialEligible: true };

test('flag off, paid, an unknown feature or a detached panel produce no card', () => {
  const { card, container } = popup();
  assert.equal(card.mount(container, undefined, 'daily-ideas', 'es'), null);
  assert.equal(card.mount(container, quota, 'unknown', 'es'), null);
  assert.equal(card.mount(popup(false).container, quota, 'daily-ideas', 'es'), null);
  assert.equal(container.children.length, 0);
});

test('two available days show a localized notice and the UTC reset date', () => {
  const { card, container } = popup();
  const notice = card.mount(container, { ...quota, blocked: false, remainingDays: 2 }, 'video-batch', 'en');
  assert.equal(notice.children.length, 2);
  assert.match(notice.children[1].textContent, /2.*2027-01-01 UTC/);
  assert.equal(card.mount(container, { ...quota, blocked: false, remainingDays: 3 }, 'video-batch', 'en'), null);
});

test('exhausted plans show an accurate localized CTA and request an authenticated checkout', async () => {
  for (const [feature,lang,label] of [['daily-ideas','es','Prueba Pro 7 días gratis, sin tarjeta'],['video-batch','en','Try Pro free for 7 days, no card required']]) {
    const { card, container } = popup(), messages = [];
    const panel = card.mount(container, quota, feature, lang, async message => {
      messages.push([message.type, message.lang]);
      return message.type === 'GET_FOUNDER_OFFER' ? { active: false } : { opened: true };
    });
    const [heading, description, button] = panel.children;
    assert.equal(panel.dataset.extensionQuota, feature);
    assert.ok(heading.textContent);
    assert.match(description.textContent, /2027-01-01 UTC/);
    assert.equal(button.textContent,label);
    await button.listeners.click();
    assert.deepEqual(messages.sort(), [['GET_FOUNDER_OFFER', lang], ['QUOTA_CHECKOUT', lang]]);
  }
  const { card, container } = popup();
  const panel = card.mount(container, { ...quota, trialEligible: false }, 'video-batch', 'es', async () => ({opened:false}));
  assert.equal(panel.children[2].textContent,'Pásate a Pro');
  await panel.children[2].listeners.click();
  assert.match(panel.children[3].textContent,/No se pudo abrir Stripe/);
});

test('the extension tracker links impression and click and leaves navigation available after a tracking error', () => {
  const ref = 'f07a88fb-e6d3-46f6-8d55-253d079a01ac';
  const messages = [], listeners = {};
  const tracker = fs.readFileSync(path.join(__dirname, '../chrome-extension/upgrade-tracking.js'), 'utf8');
  const observe = vm.runInNewContext(tracker.replace('const enabled = false;', 'const enabled = true;')
    + '\nextensionUpgradeTracking.observe', {
    URL, crypto: { randomUUID: () => ref },
    chrome: { runtime: { sendMessage(message) { messages.push(message); throw Error('Disconnected worker'); } } },
  });
  const link = { href: 'https://ytubviral.com/pricing?utm_source=extension&utm_medium=upgrade_card',
    isConnected: true, addEventListener: (event, fn) => { listeners[event] = fn; } };
  observe(link, 'daily-ideas');
  observe(link, 'daily-ideas');
  assert.doesNotThrow(() => listeners.click());
  assert.deepEqual(messages.map(message => message.event), ['upgrade_shown', 'upgrade_clicked']);
  const destination = new URL(link.href);
  assert.equal(destination.searchParams.get('ytv_funnel'), ref);
  assert.equal(destination.searchParams.get('utm_source'), 'extension');
  assert.equal(destination.searchParams.get('utm_content'), 'daily-ideas');
});
