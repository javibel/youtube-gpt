'use strict';
// Real release/catalog/pool policy and real bootstrap/store/adapters. Only the
// external SQL-shaped boundary and provider observations/transports are fakes.
const assert=require('node:assert/strict');
const release=require('../../lib/ai/ytubviral-native-release.json');
const guards=require('./fixtures/operating-budget-guards.json');
const {harness,entries}=require('./shared-runtime.test.cjs');
const {createAnthropicAdapter}=require('../../lib/ai/adapters/anthropic.cjs');
const {createOpenAIAdapter}=require('../../lib/ai/adapters/openai.cjs');
const {prepareWebProviderChange}=require('../../lib/ai/web-provider-profiles.cjs');
function fixture({provider='openai',failure='model',switched=true}={}){
 const h=harness(),s=h.state,budgetId='ytv-operating-models:2026-12';
 s.head=switched?prepareWebProviderChange(release.configuration,{scope:'public.seo-tip',providerId:'openai',revision:'synthetic-openai-active',reason:'Synthetic',actorId:'synthetic-admin'}):structuredClone(release.configuration);
 s.revisions=new Map([[release.configuration.revision,structuredClone(release.configuration)],[s.head.revision,structuredClone(s.head)]]);
 s.events=[];s.observations=[];s.failure=failure;s.provider=provider;s.runs=new Map();s.reservations=new Map();s.results=new Map();s.reserveCalls=0;
 s.budget={budget_id:budgetId,currency:'USD',limit_micros:30000000,reserved_micros:0,settled_micros:0,blocked:false,encumbered_micros:0,alert_at_24_usd:false,settled_at_24_usd:false};
 s.preflights=0;
 const price={preflight:async()=>{s.preflights++;return{upperBoundMicros:10,currency:'USD',priceVersion:'synthetic-v1'};},priceUsage:async()=>({costMicros:1,currency:'USD',priceVersion:'synthetic-v1',estimated:false})};
 const adapters=[createAnthropicAdapter({...price,models:release.models,credentialRef:release.observerPolicy.credentialRef,transport:{create:async()=>{s.dispatches.push('anthropic');return {stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify({text:'Synthetic response'})}],usage:{input_tokens:1,output_tokens:1}};}}}),createOpenAIAdapter({...price,models:release.openaiModels,credentialRef:'env:OPENAI_API_KEY',transport:{create:async()=>{s.dispatches.push('openai');return {status:'completed',output:[{type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify({text:'Synthetic response'}),annotations:[]}]}],usage:{input_tokens:1,output_tokens:1}};}}}),{providerId:'ideogram',adapterVersion:'brand-image-v1',enabled:true,credentialRef:'test:ideogram',models:{'ideogram-v3':{verified:true,executors:['ai'],capabilities:['image_generation','json','text']}},execute:async()=>assert.fail('Unfunded image task')}];
 const check=async(c,stage)=>{
  assert.equal(c.runtimeId,'web','No agent observation at startup / unchanged rollback');s.observations.push({...c,stage});
  if(c.providerId===s.provider){
   if(s.failure==='hang'){s.hungSignal=c.signal;return new Promise(resolve=>{s.resolveHang=resolve;});}
   if(s.failure===stage)throw Error('PRIVATE provider body / Authorization: synthetic-secret');
  }
  return stage==='credential'?true:{runtimeId:c.runtimeId,providerId:c.providerId,credentialRef:c.credentialRef,requestedModel:c.model,resolvedModel:c.model,exactModelMatch:true,metadataAccessible:true,selectionUnchanged:true,generationVerified:false,budgetVerified:false};
 };
 const query=async(role,sql,a=[])=>{
  s.reads.push({role,sql});if(s.databaseFailure)throw Error('Synthetic database failure');
  if(sql.includes('current_database()'))return[role==='executor'?s.executorRow:s.rows[role]];
  if(sql.includes('ensure_current_operating_model_budget_v1'))return[{budget_id:budgetId}];
  if(sql.includes('pg_catalog.pg_trigger'))return[{role_name:'ytv_ai_executor',native_month:'2026-12',status_read:true,status_write:false,guards}];
  if(sql.includes('operating_model_budget_status_v1'))return[s.budget];
  if(sql.includes('pg_advisory_xact_lock'))return[];
  if(sql.startsWith('SELECT r.payload')&&sql.includes('active_revision'))return[{payload:structuredClone(s.head)}];
  if(sql.startsWith('SELECT payload')&&sql.includes('.revisions'))return s.revisions.has(a[0])?[{payload:structuredClone(s.revisions.get(a[0]))}]:[];
  if(sql.startsWith('SELECT revision FROM')&&sql.includes('.revisions'))return s.revisions.has(a[0])?[{revision:a[0]}]:[];
  if(sql.startsWith('SELECT revision FROM')&&sql.includes('.active_revision'))return[{revision:s.head.revision}];
  if(sql.startsWith('INSERT INTO')&&sql.includes('.revisions(')){s.revisions.set(a[0],JSON.parse(a[2]));return[];}
  if(sql.startsWith('INSERT INTO')&&sql.includes('.active_revision(')){s.head=structuredClone(s.revisions.get(a[0]));return[];}
  if(sql.startsWith('INSERT INTO')&&sql.includes('.switch_events(')){s.events.push({previous_revision:a[0],revision:a[1]});return[];}
  if(sql.startsWith('SELECT previous_revision'))return s.events.filter(e=>e.revision===a[0]).slice(-1);
  if(sql.startsWith('SELECT run_id,request_fingerprint'))return[];
  if(sql.startsWith('SELECT q.run_id'))return[]; // expired undispatched recovery
  if(sql.startsWith('SELECT currency FROM')||sql.startsWith('SELECT blocked FROM')||sql.startsWith('SELECT budget_id,currency'))return[s.budget];
  if(sql.startsWith('UPDATE')&&sql.includes('.budgets SET reserved_micros=reserved_micros+')){s.reserveCalls++;s.budget.reserved_micros+=a[1];return[{budget_id:a[0]}];}
  if(sql.startsWith('UPDATE')&&sql.includes('.budgets SET reserved_micros=reserved_micros-')){s.budget.reserved_micros-=a[1];s.budget.settled_micros+=a[2];return[];}
  if(sql.startsWith('INSERT INTO')&&sql.includes('.runs(')){s.runs.set(a[0],{run_id:a[0],request_id:a[1],request_fingerprint:a[4],snapshot:JSON.parse(a[6]),status:'running',dispatch_digest:null});return[];}
  if(sql.startsWith('UPDATE')&&sql.includes('.runs SET usage=')){s.runs.get(a[0]).usage=JSON.parse(a[1]);return[];}
  if(sql.startsWith('INSERT INTO')&&sql.includes('.reservations(')){s.reservations.set(a[0],{budget_id:a[1],amount_micros:a[2],state:'reserved'});return[];}
  if(sql.startsWith('SELECT * FROM')&&sql.includes('.reservations'))return[s.reservations.get(a[0])];
  if(sql.startsWith('SELECT *,floor'))return[{...s.runs.get(a[0]),remaining_ms:10000}];
  if(sql.startsWith('UPDATE')&&sql.includes('.runs SET dispatch_digest=')){s.runs.get(a[0]).dispatch_digest=a[1];return[{remaining_ms:10000}];}
  if(sql.startsWith('SELECT request_id,snapshot'))return[s.runs.get(a[0])];
  if(sql.startsWith('SELECT payload')&&sql.includes('.results'))return s.results.has(a[0])?[{payload:s.results.get(a[0])}]:[];
  if(sql.startsWith('INSERT INTO')&&sql.includes('.results(')){s.results.set(a[0],JSON.parse(a[1]));return[];}
  if(sql.startsWith('UPDATE')&&sql.includes(".reservations SET state='settled'")){Object.assign(s.reservations.get(a[0]),{state:'settled',actual_micros:a[1]});return[];}
  if(sql.startsWith('UPDATE')&&sql.includes('.runs SET status=')){Object.assign(s.runs.get(a[0]),{status:a[1],usage:JSON.parse(a[2])});return[];}
  throw Error('Unexpected synthetic query: '+sql);
 };
 const database=role=>({role,controlSchema:'ytv_ai_v1',transaction:fn=>fn({query:(sql,a)=>query(role,sql,a)})});
 Object.assign(h.options,{adapters,readerDatabase:database('reader'),activatorDatabase:database('activator'),executorDatabase:database('executor'),storageIdentity:{...h.options.storageIdentity,controlSchema:'ytv_ai_v1'},taskCatalog:release.taskCatalog,policies:release.policies,budgetBindings:release.budgetBindings,operatingBudget:release.operatingBudget,getRuntimes:async()=>release.runtimes,checkCredential:c=>check(c,'credential'),checkModelAvailability:c=>check(c,'model'),authorize:async()=>({budgetId:release.operatingBudget.budgetId}),timeoutMs:1000});
 const e=entries(h);
 const start=()=>e.first.installSharedRuntime(h.options);
 const invoke=async(taskType)=>{const task=await e.task.getMessagesTask({taskType,userId:'synthetic-user',language:'es',instructionsVersion:'synthetic-v1',outputSchema:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}});return task.create({max_tokens:20,messages:[{role:'user',content:'Synthetic request'}]});};
 return{...h,start,invoke,service:()=>e.configuration.getConfigurationService()};
}
module.exports={fixture,release};
