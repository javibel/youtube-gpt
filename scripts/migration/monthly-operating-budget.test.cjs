'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {captureOperatingBudget}=require('../../contracts/ai/v1/operating-budget.cjs');
const release=require('../../lib/ai/ytubviral-native-release.json'),guards=require('./fixtures/operating-budget-guards.json');
const guard=captureOperatingBudget(release.operatingBudget,release.budgetBindings,release.policies);
const template='ytv-operating-models:{native_month}',id=month=>'ytv-operating-models:'+month;
const row=month=>({budget_id:id(month),currency:'USD',limit_micros:'30000000',reserved_micros:'0',settled_micros:'0',blocked:false,encumbered_micros:'0',alert_at_24_usd:false,settled_at_24_usd:false});
test('release hash registers exact monthly authorization without changing model/configuration pins or limits',()=>{
 const file=path.resolve(__dirname,'../../lib/ai/ytubviral-native-release.cjs'),real=createRequire(file),mod={exports:{}};let registered;
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:mod,AbortSignal,Buffer,require:n=>n==='./platform-web-host-registration.cjs'?{getOriginalPlatformWebHostFactory:()=>null,registerOriginalNativePlatformWebHostConfiguration:c=>{registered=c;}}:real(n)});
 mod.exports.registerYTubViralNativeRelease({getAdministrativeActor:async()=>({})});
 assert.deepEqual(release.operatingBudget,{budgetId:template,currency:'USD',monthlyLimitMicros:30000000,dailyLimitMicros:3000000,alertAtMonthlyMicros:24000000,timezone:'Europe/Madrid'});
 for(const taskType of guard.taskTypes){assert.deepEqual(release.budgetBindings[taskType],[template]);assert.equal(registered.deployment.runtime.authorize({taskType,userId:'synthetic-user'}).budgetId,template);}
 assert.equal(guard.taskTypes.length,30);assert.deepEqual(release.budgetBindings['brand.image-generation'],[]);
});
test('warm bootstrap resolves every authorized request using native month, never a cached or caller month',async()=>{
 const {harness}=require('./shared-runtime.test.cjs'),h=harness();let month='2026-12',provisions=0;
 const file=path.resolve(__dirname,'../../lib/ai/shared-runtime-bootstrap.cjs'),real=createRequire(file),mod={exports:{}};
 // Exercise actual bootstrap/readiness and authorization; capture the factory's
 // final grant rather than dispatching a synthetic provider in this boundary test.
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:mod,structuredClone,AbortController,AbortSignal,setTimeout,clearTimeout,require:n=>n==='./task-factory.cjs'?{createTaskFactory:({authorize})=>authorize}:real(n)});
 h.options.operatingBudget=release.operatingBudget;h.options.budgetBindings={summary:[template]};h.options.policies.summary.budget.currency='USD';h.state.grant={budgetId:template};
 h.state.executorQuery=async(sql,args)=>{
  if(sql.includes('current_database()'))return[h.state.executorRow];
  if(sql.includes('ensure_current_operating_model_budget_v1')){provisions++;return[{budget_id:id(month)}];}
  if(sql.includes('pg_catalog.pg_trigger'))return[{role_name:'ytv_ai_executor',native_month:month,status_read:true,status_write:false,guards}];
  if(sql.includes('operating_model_budget_status_v1'))return[row(month)];
  if(sql.includes('pg_advisory_xact_lock'))return[];
  if(sql.includes('active_revision')||sql.includes('.revisions'))return[{payload:structuredClone(h.state.head)}];
  if(sql.includes('FROM ytv_ai_test_v1.budgets')){assert.deepEqual([...args[0]],[id(month)]);return[row(month)];}
  if(sql.includes('reservations'))return[];
  throw Error(sql);
 };
 const ready=await mod.exports.createSharedRuntimeBootstrap(h.options).prepare();assert.deepEqual([...ready.readiness.budgetIds],[id('2026-12')]);
 const n=provisions;assert.equal((await ready.factory({taskType:'summary',userId:'synthetic'})).budgetId,id('2026-12'));
 month='2027-01';assert.equal((await ready.factory({taskType:'summary',userId:'synthetic'})).budgetId,id('2027-01'));assert.equal(provisions,n+2);
 h.state.grant={budgetId:id('2026-12')};await assert.rejects(ready.factory({taskType:'summary',userId:'synthetic'}),{code:'permissions'});assert.equal(provisions,n+2);
});
test('native read rejects a request spanning midnight, preserves old operation identity and stable limits',async()=>{
 const scope={runId:'monthly-run',requestId:'monthly-request',taskType:'public.seo-tip',budgetId:id('2027-01'),maximumCostMicros:3000000,currency:'USD'};
 const tx=(month,change={},previous=[])=>({query:async(sql,args)=>sql.startsWith('SELECT r.run_id')?previous:[{...row(month),native_month:month,daily_encumbered_micros:'0',...change}]});
 assert.equal(await guard.requestMaximum(tx('2027-01'),scope),3000000);
 await assert.rejects(guard.requestMaximum(tx('2027-01'),{...scope,budgetId:id('2026-12')}),{code:'quota'});
 for(const change of [{limit_micros:'30000001'},{blocked:true},{settled_micros:'30000000'},{daily_encumbered_micros:'3000000'}])await assert.rejects(guard.requestMaximum(tx('2027-01',change),scope),{code:'quota'});
 await assert.rejects(guard.requestMaximum(tx('2027-01',{},[{run_id:scope.runId,request_id:scope.requestId,task_type:scope.taskType,budget_id:id('2026-12'),amount_micros:'100'}]),scope),{code:'uncertain'});
 for(const budgetId of [template,'ytv-operating-models:2027-13','other'])assert.throws(()=>guard.validateAdmission({taskType:scope.taskType,snapshot:{providerId:'anthropic'},budgetId}),{code:'permissions'});
});
