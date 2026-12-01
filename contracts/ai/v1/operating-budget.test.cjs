'use strict';
const assert=require('node:assert/strict'),{captureOperatingBudget}=require('./operating-budget.cjs');
const policy={budgetId:'ytv-operating-models:2026-10',currency:'USD',monthlyLimitMicros:30000000,dailyLimitMicros:3000000,alertAtMonthlyMicros:24000000,timezone:'Europe/Madrid'};
const bindings={summary:[policy.budgetId],image:['separate-image-pool']},policies={summary:{budget:{currency:'USD',maxCostMicros:200000}},image:{budget:{currency:'EUR',maxCostMicros:500000}}};
let cases=0;const test=(name,fn)=>{fn();cases++;console.log('PASS '+name);};
test('approved pool data captures both model providers while preserving separately budgeted image tasks',()=>{const guard=captureOperatingBudget(policy,bindings,policies);guard.verifyAssignments([{taskType:'summary',providerId:'anthropic'},{taskType:'summary',providerId:'openai'},{taskType:'image',providerId:'ideogram'}]);assert(Object.isFrozen(guard)&&Object.isFrozen(guard.policy)&&Object.isFrozen(guard.taskTypes));});
test('an Anthropic/OpenAI profile or exception cannot escape to a separately budgeted task',()=>{const guard=captureOperatingBudget(policy,bindings,policies);for(const providerId of ['anthropic','openai'])assert.throws(()=>guard.verifyAssignments([{taskType:'summary',providerId:'anthropic'},{taskType:'image',providerId}]),e=>e.code==='permissions');});
test('an image provider cannot consume the model-only approval through another profile',()=>{assert.throws(()=>captureOperatingBudget(policy,bindings,policies).verifyAssignments([{taskType:'summary',providerId:'ideogram'},{taskType:'image',providerId:'ideogram'}]),e=>e.code==='permissions');});
test('missing, split, foreign-period and excessive per-call pools are rejected before native I/O',()=>{for(const ids of [[],['other'],[policy.budgetId,'other'],['ytv-operating-models:2026-11']])assert.throws(()=>captureOperatingBudget(policy,{summary:ids},{summary:policies.summary}),e=>e.code==='configuration');assert.throws(()=>captureOperatingBudget(policy,bindings,{...policies,summary:{budget:{currency:'USD',maxCostMicros:3000001}}}),e=>e.code==='configuration');});
test('limit, currency, timezone and unexpected configuration changes cannot broaden the approval',()=>{for(const change of [{currency:'EUR'},{monthlyLimitMicros:30000001},{dailyLimitMicros:3000001},{alertAtMonthlyMicros:25000000},{timezone:'UTC'},{authorization:true},{budgetId:'ytv-operating-models:2026-13'}])assert.throws(()=>captureOperatingBudget({...policy,...change},bindings,policies),e=>e.code==='configuration');});
test('all scoped model tasks must be resolved and no later policy replacement changes the captured scope',()=>{const source={...policy},guard=captureOperatingBudget(source,structuredClone(bindings),structuredClone(policies));source.budgetId='ytv-operating-models:2099-01';assert.equal(guard.policy.budgetId,policy.budgetId);assert.throws(()=>guard.verifyAssignments([{taskType:'image',providerId:'ideogram'}]),e=>e.code==='configuration');});
test('atomic admission restrictions reject provider/profile changes without allocating another pool',()=>{const guard=captureOperatingBudget(policy,bindings,policies);assert.equal(guard.validateAdmission({taskType:'summary',snapshot:{providerId:'openai'},budgetId:policy.budgetId}),true);assert.equal(guard.validateAdmission({taskType:'image',snapshot:{providerId:'ideogram'},budgetId:'separate-image-pool'}),true);for(const context of [{taskType:'summary',snapshot:{providerId:'ideogram'},budgetId:policy.budgetId},{taskType:'summary',snapshot:{providerId:'openai'},budgetId:'other'},{taskType:'image',snapshot:{providerId:'anthropic'},budgetId:'separate-image-pool'},{taskType:'image',snapshot:{providerId:'ideogram'},budgetId:policy.budgetId}])assert.throws(()=>guard.validateAdmission(context),e=>e.code==='permissions');});
test('declared OpenAI release models use the same automatic monthly pool and unchanged 30/3/24 caps',()=>{
 const release=require('../../../lib/ai/ytubviral-native-release.json'),budgetId='ytv-operating-models:2026-12';
 const bindings=Object.fromEntries(Object.entries(release.budgetBindings).map(([task,ids])=>[task,ids.map(id=>id.replace('{native_month}','2026-12'))]));
 const guard=captureOperatingBudget({...release.operatingBudget,budgetId},bindings,release.policies);
 assert.deepEqual([guard.policy.monthlyLimitMicros,guard.policy.dailyLimitMicros,guard.policy.alertAtMonthlyMicros],[30000000,3000000,24000000]);
 for(const model of Object.keys(release.openaiModels))for(const taskType of ['public.seo-tip','public.thumbnail-review','content.generate']){
  assert.equal(guard.validateAdmission({taskType,snapshot:{providerId:'openai',model},budgetId}),true);
  assert.throws(()=>guard.validateAdmission({taskType,snapshot:{providerId:'openai',model},budgetId:'openai-separate-pool'}),e=>e.code==='permissions');
 }
});
console.log(JSON.stringify({status:'PASS',scope:'Approved model pool configuration and profile coverage only; native enforcement is independently checked',cases}));

require('node:test')('daily and monthly exhaustion reject both profiles; status read never provisions or mutates',async()=>{
 const guard=captureOperatingBudget(policy,bindings,policies),scope={runId:'budget-test',requestId:'budget-test',taskType:'summary',budgetId:policy.budgetId,maximumCostMicros:200000,currency:'USD'};
 for(const providerId of ['anthropic','openai'])for(const [settled,daily] of [[30000000,0],[0,3000000],[30000001,0],[0,3000001]]){
  assert(guard.validateAdmission({taskType:'summary',snapshot:{providerId},budgetId:policy.budgetId}));
  await assert.rejects(guard.requestMaximum({query:async sql=>sql.startsWith('SELECT r.run_id')?[]:[{budget_id:policy.budgetId,currency:'USD',limit_micros:30000000,reserved_micros:0,settled_micros:settled,blocked:false,native_month:'2026-10',daily_encumbered_micros:daily}]},scope),{code:'quota'});
 }
 const {createControlStore}=require('./control-store.cjs'),reads=[];
 const reader=createControlStore({role:'reader',controlSchema:'ytv_ai_v1',transaction:async fn=>fn({query:async sql=>{reads.push(sql);return[{budget_id:'ytv-operating-models:2026-12',currency:'USD',limit_micros:'30000000',reserved_micros:'10',settled_micros:'30000001',blocked:true}];}})},{});
 const status=await reader.operatingBudgetStatus();assert.equal(status.settledMicros,30000001);assert.equal(status.blocked,true);assert.equal(reads.length,1);assert.match(reads[0],/^SELECT .*operating_model_budget_status_v1/);assert.doesNotMatch(reads[0],/ensure_current|INSERT|UPDATE/);
});

require('node:test')('verifyStorage accepts current production digests without an A2 migration and rejects changed guards',async()=>{
 const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),guards=require('../../../scripts/migration/fixtures/operating-budget-guards.json');
 const currentDigests=['1f0f54199dade13a04704132e85b9a3c76eb1170800477f7af16e2eeec7549cd','2637dbb3ad6ba2901e87423e88077e2ec6c632de9f495a031ebc29535f9a3855','894409723564ba512c4e4a0c76cffe46d034533d6c7be110a2f5f182b3821ab5'];
 assert.deepEqual(guards.map(g=>createHash('sha256').update(g.body.replace(/\r\n/g,'\n')).digest('hex')),currentDigests);
 const guard=captureOperatingBudget(policy,bindings,policies),reads=[];
 const tx=items=>({query:async sql=>{reads.push(sql);assert(sql.startsWith('SELECT '));return sql.includes('pg_catalog.pg_trigger')?[{role_name:'ytv_ai_executor',native_month:'2026-10',status_read:true,status_write:false,guards:items}]:[{budget_id:policy.budgetId,currency:'USD',limit_micros:'30000000',reserved_micros:'0',settled_micros:'0',blocked:false,encumbered_micros:'0',alert_at_24_usd:false,settled_at_24_usd:false}];}});
 assert.equal((await guard.verifyStorage(tx(guards))).guardsVerified,true);assert.equal(reads.length,2);
 const changed=structuredClone(guards);changed[1].body+='\n';await assert.rejects(guard.verifyStorage(tx(changed)),{code:'permissions'});
 assert.match(guards[1].body,/NEW.actual_micros>NEW.amount_micros/);assert.doesNotMatch(guards[1].body,/reservationPolicyBreached/);
 for(const name of ['control-operational.sql','control-test.sql']){const sql=fs.readFileSync(path.join(__dirname,name),'utf8');assert.match(sql,/CHECK\(reserved_micros\+settled_micros<=limit_micros\)/);assert.doesNotMatch(sql,/limit_micros OR blocked/);}
 assert(!fs.readdirSync(path.resolve(__dirname,'../../../prisma')).some(name=>/^openai-measured-settlement-.*\.sql$/.test(name)));
});
