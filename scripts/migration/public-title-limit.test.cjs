'use strict';
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { load } = require('./route-harness.cjs');

const request = ip => new Request('https://example.invalid/api/public/titles', {
  method: 'POST',
  headers: { 'x-real-ip': ip, 'x-forwarded-for': '198.51.100.8, 198.51.100.9', 'content-type': 'application/json' },
  body: JSON.stringify({ topic:'Tortilla de patatas', lang:'es' }),
});
const limiter = prisma => load('lib/public-title-limit.ts', {
  '@/lib/prisma': { prisma }, 'node:net': require('node:net'),
}).reserveTitleTrial;

// Offline fixture: exercise the actual conditional upserts and rollbacks.
// SQLite serializes writers; emulate the one-writer queue for an in-memory
// connection and replace only PostgreSQL's transaction-stable Madrid clock.
async function main() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, window_start TEXT NOT NULL)');
  db.exec("INSERT INTO rate_limits VALUES ('seo-url:192.0.2.1', 17, '2026-01-01')");
  let today = '2026-12-30';
  const sql = strings => db.prepare(strings.join('?')
    .replace("date_trunc('day', NOW() AT TIME ZONE 'Europe/Madrid')", "'" + today + "'"));
  const tx = {
    $queryRaw: (strings, ...values) => sql(strings).all(...values),
    $executeRaw: (strings, ...values) => sql(strings).run(...values).changes,
  };
  let queue = Promise.resolve();
  const prisma = {
    $transaction(fn) {
      const result = queue.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const value = await fn(tx);
          db.exec('COMMIT');
          return value;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      });
      queue = result.catch(() => {});
      return result;
    },
  };
  const instances = [limiter(prisma), limiter(prisma)];
  let dispatches = 0;
  const routes = instances.map(reserveTitleTrial => load('app/api/public/titles/route.ts', {
    '@/lib/public-title-limit': { reserveTitleTrial },
    '@/lib/ai/public-seo-output.cjs': require('../../lib/ai/public-seo-output.cjs'),
    '@/utils/prompts': load('utils/prompts.js'),
    '@/lib/ai/task-runtime': { getMessagesTask: async () => ({ create: async () => {
      dispatches++;
      return { execution:{ status:'completed', usage:{ costMicros:800 } }, accounting:{ state:'settled' },
        content:[{ text:JSON.stringify({ titles:['Cómo cuajar la tortilla', '¿Qué patatas elegir?', 'Tortilla de patatas jugosa'] }) }] };
    } }) },
  }, { AbortSignal }).POST);
  const race = async (count, ip) => {
    const before = dispatches;
    const responses = await Promise.all(Array.from({ length: count }, (_, i) => routes[i % 2](request(ip(i)))));
    assert.ok(responses.every(r => r.status === 200 || r.status === 429));
    const accepted = responses.filter(r => r.status === 200).length;
    assert.equal(dispatches - before, accepted);
    return accepted;
  };
  const hits = key => db.prepare('SELECT hits FROM rate_limits WHERE key = ?').get(key)?.hits;
  const visitors = () => db.prepare("SELECT count(*) n FROM rate_limits WHERE key LIKE 'public-titles:ip:%'").get().n;
  const globalKey = 'public-titles:global';

  assert.equal(await race(24, i => i % 2 ? '192.0.2.1' : '::ffff:c000:201'), 3);
  assert.equal(hits(globalKey), 3);
  assert.equal(hits('public-titles:ip:192.0.2.1'), 3);
  assert.equal(await race(12, i => i % 2 ? '2001:DB8::1' : '2001:db8:0:0:0:0:0:1'), 3);
  assert.equal(await race(130, i => '198.51.100.' + (i + 1)), 94);
  assert.equal(hits(globalKey), 100);
  assert.equal(visitors(), 96);
  assert.equal(await race(4, () => '203.0.113.1'), 0);
  assert.equal(visitors(), 96);

  today = '2026-12-31';
  assert.equal(await race(10, () => '192.0.2.1'), 3);
  assert.equal(visitors(), 1);
  assert.equal(hits(globalKey), 3);
  assert.equal(hits('seo-url:192.0.2.1'), 17);
  for (const ip of ['', 'bad', 'fe80::a%3', '192.0.2.1, 192.0.2.2']) {
    await assert.rejects(instances[0](request(ip)), /unavailable/);
  }
  await assert.rejects(instances[0](new Request('https://example.invalid')), /unavailable/);
  const broken = limiter({ $transaction: fn => prisma.$transaction(t => fn({
    ...t, $queryRaw: (s, key, ...args) => key === globalKey ? t.$queryRaw(s, key, ...args) : [{ hits: -1 }],
  })) });
  await assert.rejects(broken(request('192.0.2.2')), /receipt/);
  assert.equal(hits(globalKey), 3);
  db.close();
  await assert.rejects(instances[0](request('192.0.2.2')));
  console.log('PASS public title limits: simultaneous requests, transaction rollback, 3/IP, 100/global, daily reset, IP cleanup and fail-closed (in-memory SQLite fixture)');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
