'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {createHash,createPublicKey}=require('node:crypto');
const {captureOperatingBudget}=require('../../contracts/ai/v1/operating-budget.cjs');
// Keep historical fixed-month guard coverage alongside the rolling release tests.
const currentRelease=require('../../lib/ai/ytubviral-native-release.json');
const release=JSON.parse(JSON.stringify(currentRelease).replaceAll('ytv-operating-models:{native_month}','ytv-operating-models:2026-12'));
// Public trigger bodies captured from the reviewed operating-models-budget.sql.
// Their hashes are checked by the actual verifyStorage implementation, unmocked.
const guards=require('./fixtures/operating-budget-guards.json');
const budgetId='ytv-operating-models:2026-12';
const guard=captureOperatingBudget(release.operatingBudget,release.budgetBindings,release.policies);
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
const sha=s=>createHash('sha256').update(s).digest('hex');
const month=iso=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit'}).format(new Date(iso));
const row=()=>({budget_id:budgetId,currency:'USD',limit_micros:'30000000',reserved_micros:'0',settled_micros:'0',blocked:false,encumbered_micros:'0',alert_at_24_usd:false,settled_at_24_usd:false});
const scope=taskType=>({runId:'december-run',requestId:'december-request',taskType,budgetId,maximumCostMicros:3000000,currency:'USD'});
function storage(nativeMonth='2026-12',changes={},inspectionChanges={}){
 return {async query(sql,params){
  if(sql.includes('pg_catalog.pg_trigger')){
   assert(sql.includes("clock_timestamp() AT TIME ZONE 'Europe/Madrid'"));
   assert.deepEqual(params,[guards.map(g=>g.name)]);
   return [{role_name:'ytv_ai_reader',native_month:nativeMonth,status_read:true,status_write:false,guards:structuredClone(guards),...inspectionChanges}];
  }
  assert(sql.includes('FROM ytv_ai_v1.operating_model_budget_status_v1 WHERE budget_id=$1'));
  assert.deepEqual(params,[budgetId]);return changes.missing?[]:[{...row(),...changes}];
 }};
}
function admission(nativeMonth='2026-12',changes={},previous=[]){
 return {async query(sql,params){
  if(sql.startsWith('SELECT r.run_id'))return previous;
  assert(sql.includes("clock_timestamp() AS instant"));
  assert(sql.includes("AT TIME ZONE 'Europe/Madrid'"));
  assert.deepEqual(params,[budgetId]);
  return changes.missing?[]:[{...row(),native_month:nativeMonth,daily_encumbered_micros:'0',...changes}];
 }};
}
test('December release captures all 30 model tasks, the same 30/3/24 USD limits, and unfunded image task',()=>{
 assert.deepEqual(release.operatingBudget,{budgetId,currency:'USD',monthlyLimitMicros:30000000,dailyLimitMicros:3000000,alertAtMonthlyMicros:24000000,timezone:'Europe/Madrid'});
 assert.equal(guard.taskTypes.length,30);assert.equal(Object.keys(release.budgetBindings).length,31);
 for(const task of guard.taskTypes)assert.deepEqual(release.budgetBindings[task],[budgetId]);
 assert.deepEqual(release.budgetBindings['brand.image-generation'],[]);
 const assignments=Object.entries(release.configuration.profiles.Preservado).filter(([taskType])=>Object.hasOwn(release.budgetBindings,taskType)).map(([taskType,s])=>({taskType,providerId:s.providerId}));
 guard.verifyAssignments(assignments);
});
test('release hash admits registration and the current native-month binding for every bound task',()=>{
 const file=path.resolve(__dirname,'../../lib/ai/ytubviral-native-release.cjs'),real=createRequire(file),mod={exports:{}};let registered;
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:mod,AbortSignal,Buffer,require:id=>id==='./platform-web-host-registration.cjs'?{getOriginalPlatformWebHostFactory:()=>null,registerOriginalNativePlatformWebHostConfiguration:c=>{registered=c;}}:real(id)},{filename:file});
 mod.exports.registerYTubViralNativeRelease({getAdministrativeActor:async()=>({})});
 assert(registered);
 assert.deepEqual(registered.deployment.runtime.operatingBudget,currentRelease.operatingBudget);
 for(const taskType of guard.taskTypes)assert.equal(registered.deployment.runtime.authorize({taskType,userId:'synthetic-user'}).budgetId,currentRelease.operatingBudget.budgetId);
 assert.throws(()=>registered.deployment.runtime.authorize({taskType:'brand.image-generation',userId:'synthetic-user'}));
});
test('observer configuration digest and public-key pins still match their unchanged inputs',()=>{
 assert.equal(sha(canonical(release.configuration)),release.observerPolicy.configurationDigest);
 assert.equal(release.configuration.revision,release.observerPolicy.configurationRevision);
 for(const [side,pin] of Object.entries(release.pins)){
  const der=Buffer.from(pin.spkiDerBase64,'base64');
  assert.equal(sha(der),pin.spkiSha256);assert.equal(createPublicKey({key:der,format:'der',type:'spki'}).asymmetricKeyType,'ed25519');
  assert.deepEqual(release.observerPolicy[side],{peerId:pin.peerId,keyId:pin.keyId});
 }
});
test('verifyStorage accepts December for both native runtime roles with the exact reviewed SQL guards',async()=>{
 for(const role_name of ['ytv_ai_reader','ytv_ai_executor']){
  const result=await guard.verifyStorage(storage('2026-12',{}, {role_name}));
  assert.equal(result.nativeMonth,'2026-12');assert.equal(result.guardsVerified,true);
 }
});
test('Madrid midnight boundary denies early activation and accepts December from 23:00 UTC',async()=>{
 const before=month('2026-11-30T22:59:59.999Z'),after=month('2026-11-30T23:00:00.000Z');
 assert.equal(before,'2026-11');assert.equal(after,'2026-12');
 await assert.rejects(guard.verifyStorage(storage(before)),{code:'permissions'});
 await assert.rejects(guard.requestMaximum(admission(before),scope(guard.taskTypes[0])),{code:'quota'});
 await guard.verifyStorage(storage(after));
 assert.equal(await guard.requestMaximum(admission(after),scope(guard.taskTypes[0])),3000000);
});
test('every bound task can reserve December within its existing per-call policy',async()=>{
 for(const taskType of guard.taskTypes){
  const s={...scope(taskType),maximumCostMicros:release.policies[taskType].budget.maxCostMicros};
  assert.equal(await guard.requestMaximum(admission(),s),s.maximumCostMicros);
  assert.equal(guard.validateAdmission({taskType,snapshot:{providerId:'anthropic'},budgetId}),true);
 }
});
test('November release remains rejected after midnight, and December is rejected in January',async()=>{
 const priorId='ytv-operating-models:2026-11';
 const prior=captureOperatingBudget({...release.operatingBudget,budgetId:priorId},{summary:[priorId]},{summary:{budget:{currency:'USD',maxCostMicros:3000000}}});
 await assert.rejects(prior.verifyStorage(storage()),{code:'permissions'});
 await assert.rejects(prior.requestMaximum({query:async sql=>sql.startsWith('SELECT r.run_id')?[]:[{...row(),budget_id:priorId,native_month:'2026-12',daily_encumbered_micros:'0'}]},{...scope('summary'),budgetId:priorId}),{code:'quota'});
 await assert.rejects(guard.verifyStorage(storage('2027-01')),{code:'permissions'});
 await assert.rejects(guard.requestMaximum(admission('2027-01'),scope(guard.taskTypes[0])),{code:'quota'});
});
test('missing, blocked, wrong-currency and oversized December rows cannot open storage or admission',async()=>{
 for(const change of [{missing:true},{blocked:true},{currency:'EUR'},{limit_micros:'30000001'}]){
  await assert.rejects(guard.verifyStorage(storage('2026-12',change)),{code:'quota'});
  await assert.rejects(guard.requestMaximum(admission('2026-12',change),scope(guard.taskTypes[0])),{code:'quota'});
 }
});
test('headroom gates new work while the policy ceiling remains stable and DB guards cap quotes',async()=>{
 const s=scope(guard.taskTypes[0]);
 assert.equal(await guard.requestMaximum(admission('2026-12',{daily_encumbered_micros:'2900000'}),s),s.maximumCostMicros);
 assert.equal(await guard.requestMaximum(admission('2026-12',{settled_micros:'29950000'}),s),s.maximumCostMicros);
 for(const change of [{daily_encumbered_micros:'3000000'},{settled_micros:'30000000'}])await assert.rejects(guard.requestMaximum(admission('2026-12',change),s),{code:'quota'});
});
test('24 USD alert integrity is unchanged',async()=>{
 await guard.verifyStorage(storage('2026-12',{reserved_micros:'24000000',encumbered_micros:'24000000',alert_at_24_usd:true}));
 await guard.verifyStorage(storage('2026-12',{settled_micros:'24000000',encumbered_micros:'24000000',alert_at_24_usd:true,settled_at_24_usd:true}));
 await assert.rejects(guard.verifyStorage(storage('2026-12',{settled_micros:'24000000',encumbered_micros:'24000000',alert_at_24_usd:false,settled_at_24_usd:true})),{code:'quota'});
});
test('tampered SQL guard and writable status view remain denied',async()=>{
 const altered=structuredClone(guards);altered[0].body+='\n';
 for(const change of [{guards:altered},{status_write:true},{role_name:'unapproved_role'}])await assert.rejects(guard.verifyStorage(storage('2026-12',{},change)),{code:'permissions'});
});
test('previous November operation cannot be rebound to December; same-month retry keeps original ceiling',async()=>{
 const s=scope(guard.taskTypes[0]),previous={run_id:s.runId,request_id:s.requestId,task_type:s.taskType,budget_id:budgetId,amount_micros:'12345'};
 assert.equal(await guard.requestMaximum(admission('2026-12',{},[previous]),s),s.maximumCostMicros);
 await assert.rejects(guard.requestMaximum(admission('2026-12',{},[{...previous,budget_id:'ytv-operating-models:2026-11'}]),s),{code:'uncertain'});
});
