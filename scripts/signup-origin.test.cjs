const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const url = p => require('node:url').pathToFileURL(require.resolve(p)).href;

let session = { user: { id: 'u1' } }, writes = [];
globalThis.fixtureOrigin = {
  auth: async () => session,
  prisma: { user: { updateMany: async q => { writes.push(q); return { count: 1 }; } } },
};
const hooks = registerHooks({ resolve(s, c, next) {
  const js = t => ({ shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(t) });
  if (s === '@/auth') return js('export const auth = globalThis.fixtureOrigin.auth');
  if (s === '@/lib/prisma') return js('export const prisma = globalThis.fixtureOrigin.prisma');
  if (s === '@/lib/rate-limit-db') return js('export const rateLimitRequest = async () => true');
  if (s === '@/lib/signup-origin') return { shortCircuit: true, url: url('../lib/signup-origin.ts') };
  if (s === 'next/server') return { shortCircuit: true, url: url('next/server') };
  return next(s, c);
} });
const { POST } = require('../app/api/signup-origin/route.ts');
const { originLanding, originReferrer } = require('../lib/signup-origin.ts');
hooks.deregister();
const { NextRequest } = require('next/server');
const post = async body => { writes = []; return (await POST(new NextRequest('https://ytubviral.com/api/signup-origin',
  { method: 'POST', body: JSON.stringify(body) }))).status; };

test('keeps path and campaign only', () => {
  assert.equal(originLanding('/signup?utm_source=extension&utm_medium=popup&email=a@b.c&token=x'), '/signup?utm_source=extension&utm_medium=popup');
  assert.equal(originLanding('/es/embed'), '/es/embed');
  for (const bad of ['//evil.com', '/\\evil.com', 'https://x.com/', '', null, 3]) assert.equal(originLanding(bad), undefined);
});
test('keeps only the external site', () => {
  assert.equal(originReferrer('https://www.google.com/search?q=secret', 'ytubviral.com'), 'https://www.google.com');
  assert.equal(originReferrer('android-app://com.google.android.gm/', 'ytubviral.com'), 'android-app://com.google.android.gm');
  for (const bad of ['https://accounts.google.com/', 'https://ytubviral.com/x', 'javascript:alert(1)', 'x', null]) assert.equal(originReferrer(bad, 'ytubviral.com'), undefined);
});
test('fills only empty fields of the caller\'s just-created account', async () => {
  assert.equal(await post({ landing: '/trends', referrer: 'https://www.youtube.com/shorts/x', id: 'other' }), 200);
  assert.equal(writes.length, 2);
  for (const w of writes) {
    assert.equal(w.where.id, 'u1');
    assert.ok(Date.now() - w.where.createdAt.gte <= 30 * 60_000 + 1000);
  }
  assert.equal(writes[0].where.signupLandingPage, null);
  assert.deepEqual(writes[0].data, { signupLandingPage: '/trends' });
  assert.equal(writes[1].where.signupReferrer, null);
  assert.deepEqual(writes[1].data, { signupReferrer: 'https://www.youtube.com' });
});
test('rejects anonymous callers and ignores junk', async () => {
  assert.equal(await post('junk'), 200); assert.equal(writes.length, 0);
  session = null; assert.equal(await post({ landing: '/' }), 401); assert.equal(writes.length, 0);
});
