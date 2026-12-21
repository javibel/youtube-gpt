'use strict';
const assert = require('node:assert/strict');
const { load } = require('./route-harness.cjs');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('prisma/migrations/20261221093000_resend_budget/migration.sql','utf8'));
let sent = 0;
const prisma = { async $executeRaw([query]) {
  const local = query.replace("(now() AT TIME ZONE 'UTC')::date", "date('now')");
  return sql.prepare(local).run().changes;
}};
const transport = load('lib/send-email.ts', {'@/lib/prisma':{prisma}}, {
  process:{env:{VERCEL_ENV:'production', RESEND_API_KEY:'synthetic'}},
  fetch:async (_,options)=>{
    const body=JSON.parse(options.body);
    assert.equal(body.from,'YTubViral <hello@ytubviral.com>');
    assert.equal(body.reply_to,'hello@ytubviral.com');
    if(options.headers['Idempotency-Key']) assert(!body.headers);
    sent++;
    return Response.json({id:'synthetic'});
  }
});
(async()=>{
  const message={to:'fixture@example.invalid',subject:'Fixture',html:'<p>Fixture</p>'};
  await Promise.all(Array.from({length:99},()=>transport.sendTransactionalEmail(message)));
  const outcomes=await Promise.all(['trial-a','trial-b'].map(idempotencyKey=>
    transport.sendDomainEmailOriginal({...message,idempotencyKey})));
  assert.deepEqual(outcomes.sort(),['not-issued','provider-accepted']);
  assert.equal(sent,100);
  console.log('PASS shared daily budget and transactional headers');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>sql.close());
