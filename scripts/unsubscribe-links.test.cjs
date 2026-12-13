const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');

process.env.EMAIL_TOKEN_SECRET = 'fixture-only';
delete process.env.NEXTAUTH_SECRET;
const queries = [];
globalThis.fixturePrisma = { user: { async findMany(query) {
  queries.push(query);
  return query.where.id.in.filter(id => id !== 'missing').map(id => ({ id }));
} } };
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@/lib/prisma') return {
      shortCircuit:true, url:'data:text/javascript,export const prisma = globalThis.fixturePrisma'
    };
    if (specifier === '@/lib/email-token') return {shortCircuit:true,
      url:require('node:url').pathToFileURL(require.resolve('../lib/email-token.ts')).href};
    return next(specifier, context);
  }
});
const { POST } = require('../app/api/internal/unsubscribe-links/route.ts');
const { verifyUnsubscribe } = require('../lib/email-token.ts');
hooks.deregister();

async function post(body, status, authorization = 'Bearer dedicated') {
  const res = await POST(new Request('https://example.invalid/', {
    method:'POST', headers:{authorization}, body
  }));
  assert.equal(res.status,status);
  assert.equal(res.headers.get('cache-control'),'no-store');
  const data = await res.json();
  if (status !== 200) assert.deepEqual(data,{});
  return data;
}

test('disabled and unauthorized requests never query users', async () => {
  delete process.env.CAMPAIGN_LINK_SECRET;
  await post('{}',503);
  process.env.CAMPAIGN_LINK_SECRET = '  ';
  await post('{}',503);
  process.env.CAMPAIGN_LINK_SECRET = 'dedicated';
  for (const header of ['', 'Bearer incorrect', 'dedicated']) await post('{}',401,header);
  assert.equal(queries.length,0);
});

test('reject malformed, oversized and invalid batches before lookup', async () => {
  process.env.CAMPAIGN_LINK_SECRET = 'dedicated';
  await post('{',400);
  await post(' '.repeat(74000) + '{"userIds":["a"]}',400);
  for (const userIds of [null, [], 'x', [1], [''], ['x y'], ['x@y'], ['a'.repeat(129)], Array(501).fill('a')])
    await post(JSON.stringify({userIds}),400);
  assert.equal(queries.length,0);
});

test('500 entries, one ID-only query, existing users only, real verifier', async () => {
  process.env.CAMPAIGN_LINK_SECRET = 'dedicated';
  const userIds = [...Array(498).fill('abc'),'missing','user-2'];
  const data = await post(JSON.stringify({userIds}),200);
  assert.deepEqual(queries,[{where:{id:{in:['abc','missing','user-2']}},select:{id:true}}]);
  assert.deepEqual(Object.keys(data),['links']);
  assert.deepEqual(Object.keys(data.links),['abc','user-2']);
  for (const [id,link] of Object.entries(data.links)) {
    const url = new URL(link);
    assert.equal(url.origin + url.pathname,'https://ytubviral.com/api/email/unsubscribe');
    assert.equal(verifyUnsubscribe(url.searchParams.get('token')),id);
  }
});
