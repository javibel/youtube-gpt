'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const source = name => fs.readFileSync('chrome-extension/' + name + '.js', 'utf8');

function fixture() {
  let install, url;
  const store = {}, events = [];
  const chrome = {
    runtime: { onInstalled: { addListener(fn) { install = fn; } }, onMessage: { addListener() {} } },
    storage: { onChanged: { addListener() {} }, local: {
      async get() { return store; }, async set(data) { Object.assign(store, data); },
    } },
    tabs: { async create(tab) { url = tab.url; } },
  };
  const send = vm.runInNewContext(source('background') + '\napiFetch = mock; handleMessage', {
    URL, chrome, crypto, mock: async (_, init) => events.push(JSON.parse(init.body)),
  });
  const step = (step, completed = true) => send({ type: 'GUIDE_STEP', step, completed }, {
    frameId: 0, documentId: 'test', tab: { id: 1 },
    url: step === 'welcome' ? url : 'https://www.youtube.com/watch?v=abcdefghijk',
  });
  return { store, events, step, install: reason => install({ reason }) };
}

test('install only, ordered steps, concurrent tabs and completion cannot replay the guide', async () => {
  const h = fixture();
  h.install('update');
  assert.equal(h.store.ytv_guide, undefined);
  h.install('install');
  assert.equal(await h.step('seo'), false);
  for (const step of ['welcome', 'video', 'seo', 'comparator']) {
    assert.deepEqual(await Promise.all([h.step(step), h.step(step)]), [true, false]);
    assert.equal(h.events.at(-1).step, step);
  }
  assert.equal(h.events.length, 4);
  assert(h.events.every(e => e.completed && e.event === 'onboarding_step' && e.ref === h.events[0].ref));
  assert.equal(h.store.ytv_guide, null);
  assert.equal(await h.step('welcome'), false);
});

test('skip ends every step with completed=false', async () => {
  for (const end of ['welcome', 'video', 'seo', 'comparator']) {
    const h = fixture();
    h.install('install');
    for (const name of ['welcome', 'video', 'seo', 'comparator']) await h.step(name, name !== end);
    assert.equal(h.events.at(-1).step, end);
    assert.equal(h.events.at(-1).completed, false);
    assert.equal(h.store.ytv_guide, null);
  }
});

test('SEO completion requires the current card in a visible tab', async () => {
  let intersect, valid = false;
  const messages = [];
  const document = { body: { append() {} }, addEventListener() {},
    createElement: () => ({ append() {}, addEventListener() {} }) };
  const guide = vm.runInNewContext(source('onboarding') + '\nextensionGuide', {
    document, location: { origin: 'https://www.youtube.com' },
    chrome: { storage: { onChanged: { addListener() {} }, local: { get: async () => ({ ytv_guide: { step: 'seo' } }) } },
      runtime: { sendMessage: async msg => messages.push(msg) } },
    extensionLocale: { text: (_, en) => en }, shellState: { open: true, tab: 'page' },
    getPageType: () => 'video', getVideoId: () => 'abcdefghijk',
    IntersectionObserver: class { constructor(cb) { intersect = cb; } observe() {} disconnect() {} },
  });
  await guide.page();
  guide.score({ isConnected: true }, () => valid);
  intersect([{ isIntersecting: true }]);
  valid = true;
  intersect([{ isIntersecting: false }]);
  document.hidden = true;
  intersect([{ isIntersecting: true }]);
  assert.equal(messages.length, 0);
  document.hidden = false;
  intersect([{ isIntersecting: true }]);
  assert.equal(messages[0].step, 'seo');
  assert.equal(messages[0].completed, true);
});
