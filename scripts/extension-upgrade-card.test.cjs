'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../chrome-extension/upgrade-card.js'), 'utf8');

function popup({ enabled = false, feature = 'daily-ideas', connected = true } = {}) {
  const events = [];
  const card = vm.runInNewContext(
    source.replace('const enabled = false;', 'const enabled = ' + enabled + ';')
      .replace("const feature = 'daily-ideas';", 'const feature = ' + JSON.stringify(feature) + ';')
      + '\nextensionUpgradeCard',
    { URL, extensionUpgradeTracking: { observe: (link, origin) => events.push({ link, origin }) } },
  );
  const doc = { createElement: tag => ({
    tag, children: [],
    append(...nodes) { this.children.push(...nodes); },
  }) };
  const container = { ...doc.createElement('div'), ownerDocument: doc, isConnected: connected };
  return { card, container, events };
}

test('shipped switch leaves the popup empty and records no impression', () => {
  assert.match(source, /const enabled = false;/);
  const { card, container, events } = popup();
  assert.equal(card.mount(container, { isPro: false }, 'es'), null);
  assert.equal(container.children.length, 0);
  assert.equal(events.length, 0);
});

test('enabled card suppresses paid, missing, and ambiguous identity', () => {
  const { card, container, events } = popup({ enabled: true });
  for (const owner of [null, {}, { isPro: true }, { isPro: 'false' }]) {
    assert.equal(card.mount(container, owner, 'en'), null);
  }
  assert.equal(events.length, 0);
});

test('a Free identity sees localized copy and a fixed destination with the feature origin', () => {
  for (const [feature, language, title, action] of [
    ['daily-ideas', 'es', 'Planes de YTubViral', 'Comparar planes'],
    ['video-batch', 'en', 'YTubViral plans', 'Compare plans'],
  ]) {
    const { card, container, events } = popup({ enabled: true, feature });
    const section = card.mount(container, { isPro: false }, language);
    assert.equal(container.children[0], section);
    const [heading, description, link] = section.children;
    assert.equal(heading.textContent, title);
    assert.match(description.textContent, feature === 'daily-ideas' ? /ideas diarias/ : /video metrics/);
    assert.equal(link.textContent, action);
    assert.equal(link.rel, 'noopener noreferrer');
    const destination = new URL(link.href);
    assert.equal(destination.origin + destination.pathname, 'https://ytubviral.com/pricing');
    assert.equal(destination.searchParams.get('utm_source'), 'extension');
    assert.equal(destination.searchParams.get('utm_medium'), 'upgrade_card');
    assert.equal(destination.searchParams.get('utm_content'), feature);
    assert.deepEqual(events, [{ link, origin: feature }]);
  }
});

test('detached views and unknown features cannot render an upgrade card', () => {
  for (const options of [{ connected: false }, { feature: 'unexpected' }]) {
    const { card, container } = popup({ enabled: true, ...options });
    assert.equal(card.mount(container, { isPro: false }, 'en'), null);
  }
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
