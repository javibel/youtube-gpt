const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./migration/route-harness.cjs');
const load = harness.load ?? harness;
const { TEMPLATES, languageInstruction } = load('utils/prompts.js');
const topicModule = fetch => load('lib/youtube-topic.ts', {}, { fetch, AbortSignal, URL });

test('recognizes a pasted video link and nothing else', () => {
  const { videoIdFromTopic: id } = topicModule(async () => { throw Error('no network'); });
  for (const link of ['https://www.youtube.com/watch?v=Ov0TojBVeBA', 'youtu.be/Ov0TojBVeBA?si=x', ' https://m.youtube.com/watch?app=desktop&v=Ov0TojBVeBA&t=3s ', 'https://www.youtube.com/shorts/Ov0TojBVeBA'])
    assert.equal(id(link), 'Ov0TojBVeBA', link);
  for (const other of ['how to edit youtube.com/watch?v=Ov0TojBVeBA faster', 'https://evil.example/watch?v=Ov0TojBVeBA', 'https://www.youtube.com/@canal', 'https://www.youtube.com/watch?v=short', '', null])
    assert.equal(id(other), null, String(other));
});

test('an unavailable video does not stop the generation', async () => {
  const ok = topicModule(async () => ({ ok: true, json: async () => ({ title: ' La señal WOW ', author_name: 'Canal' }) }));
  assert.deepEqual({ ...await ok.readVideoTopic('https://youtu.be/Ov0TojBVeBA') }, { title: 'La señal WOW', author: 'Canal' });
  assert.equal(await ok.readVideoTopic('la señal WOW'), null);
  assert.equal(await topicModule(async () => ({ ok: false })).readVideoTopic('https://youtu.be/Ov0TojBVeBA'), null);
  assert.equal(await topicModule(async () => { throw Error('timeout'); }).readVideoTopic('https://youtu.be/Ov0TojBVeBA'), null);
});

test('title prompt uses the video title, the current year and no undefined fields', () => {
  const plain = TEMPLATES.title.prompt({ tema: 'Peru' });
  assert.ok(plain.includes('TOPIC: Peru') && plain.includes(String(new Date().getFullYear())) && !plain.includes('undefined'));
  const video = TEMPLATES.title.prompt({ tema: 'https://youtu.be/Ov0TojBVeBA', _videoTitle: 'La señal WOW', _videoAuthor: 'Canal' });
  assert.ok(video.includes('La señal WOW') && !video.includes('youtu.be'));
});

test('titles follow the topic language; other templates keep the interface language', () => {
  assert.match(languageInstruction('title', 'en'), /language the topic is written in/);
  assert.match(languageInstruction('title', 'es'), /Spanish\.$/);
  assert.match(languageInstruction('script', 'en'), /ENTIRE response in English/);
  assert.equal(languageInstruction('script', 'es'), '');
});
