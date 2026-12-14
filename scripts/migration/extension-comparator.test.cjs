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
