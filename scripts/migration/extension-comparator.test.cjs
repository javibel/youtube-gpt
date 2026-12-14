'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { rows } = vm.runInNewContext(fs.readFileSync('chrome-extension/comparator.js', 'utf8') + '\nextensionComparator');
const videos = Array.from({length: 11}, (_, videoId) => ({
  videoId, title: 'Video ' + videoId, vph: videoId === 0 ? null : videoId,
  engagement: 15 - videoId, ageHours: videoId + 1
}));

test('Free and unknown plans lock the third selection before sorting and omit its numbers', () => {
  for (const plan of [false, null, undefined]) {
    const list = rows(videos, plan, 'vph', -1);
    assert.deepEqual(Array.from(list, v => v.videoId), [1,0,2,3,4,5,6,7,8,9]);
    assert(list.slice(2).every(v => v.locked && !('vph' in v) && !('engagement' in v) && !('ageHours' in v)));
  }
});

test('Pro sorts up to ten in both directions with unavailable values last', () => {
  for (const key of ['vph', 'engagement', 'ageHours']) {
    for (const order of [1,-1]) {
      const list = rows(videos, true, key, order);
      assert.equal(list.length, 10);
      assert(list.every((v,i) => !v.locked && (!i || v[key] == null || order * (v[key] - list[i-1][key]) >= 0)));
      if (key === 'vph') assert.equal(list.at(-1).vph, null);
    }
  }
});

test('thumbnail clicks reuse cached rows, show one offer at three, cap at ten and retire', async () => {
  const events = [], picks = [], offers = [];
  class Element {
    constructor() { this.dataset = {}; this.children = []; }
    append(...items) { this.children.push(...items); }
    replaceChildren() { this.children = []; }
    remove() { this.removed = true; }
    addEventListener(_, cb) { this.click = () => cb({ preventDefault() {}, stopPropagation() {} }); }
    setAttribute() {}
    querySelector() { return null; }
    child() { const e = new Element(); this.append(e); return e; }
    createTHead() { return this.child(); }
    createTBody() { return this.child(); }
    insertRow() { return this.child(); }
    insertCell() { return this.child(); }
  }
  const document = { body: new Element(), createElement: () => new Element(), querySelectorAll: () => picks };
  const client = vm.runInNewContext(fs.readFileSync('chrome-extension/comparator.js', 'utf8') + '\nextensionComparator', {
    document, uiLanguage: 'es', extensionLocale: { text: (_, en) => en, webUrl: path => path },
    extensionValueOffer: { mount: async (...args) => { offers.push(args[5]); } },
    readVphCache: id => videos[id], extractVideoIdFromThumb: el => el.id,
    sendMsg: async msg => { events.push(msg.event || msg.type); return { id: 'free', isPro: false }; },
  });
  for (const { videoId } of videos) {
    const thumb = new Element();
    thumb.id = String(videoId);
    client.attach(thumb, thumb.id);
    picks.push(thumb.children[0]);
    picks.at(-1).click();
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.deepEqual(events, ['comparator_opened', 'GET_USER', 'comparator_limit_hit']);
  assert.deepEqual(offers, ['comparator']);
  assert(picks[10].disabled);
  const panel = document.body.children[0];
  const body = panel.children[0].children[1];
  assert.equal(body.children.length, 10);
  assert.equal(body.children[2].children[1].className, 'ytv-locked');
  client.expire('0');
  assert(!picks[10].disabled);
  client.reset();
  assert(panel.removed);
});
