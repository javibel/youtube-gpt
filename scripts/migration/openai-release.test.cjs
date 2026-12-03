'use strict';
// Original release -> native owner -> HTTP adapter -> pricing -> control store.
// All external boundaries are in-memory fixtures; no database or provider I/O.
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {createRegistry}=require('../../contracts/ai/v1/core.cjs');
const {createControlStore}=require('../../contracts/ai/v1/control-store.cjs');
const {createTaskRunner}=require('../../contracts/ai/v1/task-runner.cjs');
const {toResponse}=require('../../lib/ai/adapters/openai.cjs');
const {createOpenAIPricing}=require('../../lib/ai/adapters/openai-pricing.cjs');
const release=require('../../lib/ai/ytubviral-native-release.json');
const req=()=>({requestId:'synthetic-openai',taskType:'public.seo-tip',contractVersion:'1.0',inputVersion:'1.0',language:'es',instructions:'Synthetic instructions',instructionsVersion:'synthetic-v1',messages:[{role:'user',content:[{type:'text',text:'Synthetic input'}]}],requiredCapabilities:['text'],toolPolicy:{allowed:[],maxCalls:0},budget:{currency:'USD',maxCostMicros:3000000,maxOutputTokens:1000,deadlineMs:3000}});
const wire=model=>({model,service_tier:'default',status:'completed',output:[{type:'reasoning',summary:[]},{type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:'Synthetic response',annotations:[]}]}],usage:{input_tokens:1000,output_tokens:100,total_tokens:1100,input_tokens_details:{cached_tokens:200,cache_write_tokens:300,cache_write_tokens_details:{ttl_30m_tokens:300,ttl_12h_tokens:0}},output_tokens_details:{reasoning_tokens:80}}});
function captureRelease(){
 const file=path.resolve(__dirname,'../../lib/ai/ytubviral-native-release.cjs'),real=createRequire(file),entry={exports:{}};let config;
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:entry,Buffer,AbortSignal,require:id=>id==='./platform-web-host-registration.cjs'?{getOriginalPlatformWebHostFactory:()=>null,registerOriginalNativePlatformWebHostConfiguration:c=>{config=c;}}:real(id)});
 entry.exports.registerYTubViralNativeRelease({getAdministrativeActor:()=>assert.fail('No actor read')});return config;
}
function rig(model='gpt-6.1-terra',change=()=>{},key='synthetic-key'){
 const config=captureRelease(),calls=[],file=path.resolve(__dirname,'../../lib/ai/adapters/native-provider-owner.cjs'),real=createRequire(file),entry={exports:{}};
 const fakeFetch=()=>{const fetch=async(url,options)=>{
  calls.push({url,options});let value;
  if(options.method==='GET')value={id:model,object:'model'};
  else{assert.equal(options.headers.authorization,'Bearer synthetic-key');const payload=JSON.parse(options.body);assert.equal(payload.service_tier,'default');assert.deepEqual(payload.prompt_cache_options,{ttl:'30m'});value=wire(payload.model);change(value);}
  const response=new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});Object.defineProperty(response,'url',{value:url});response.nativeClosed=async()=>{};return response;
 };fetch.stop=async()=>({drained:true,uncertain:false});return fetch;};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:entry,Buffer,AbortController,AbortSignal,setTimeout,clearTimeout,structuredClone,require:id=>id==='./openai-https.cjs'?{createOpenAIHttpsFetch:fakeFetch}:real(id)});
 const owner=entry.exports.createNativeWebProviderOwner({stopTimeoutMs:1000,openai:{...config.providers.openai,credentialRef:'env:OPENAI_API_KEY',readCredential:()=>key,resolveAddress:()=>assert.fail('No DNS')}});
 const registry=createRegistry();owner.adapters.forEach(a=>registry.register(a));
 const cfg={contractVersion:'1.0',revision:'synthetic-only',fallback:'none',activeProfile:'test',profiles:{test:{'public.seo-tip':{providerId:'openai',model}}},exceptions:[]};
 const budget={currency:'USD',reserved_micros:0,settled_micros:0,limit_micros:30000000,blocked:false},runs=new Map(),reservations=new Map(),results=new Map();
 const query=async(sql,a=[])=>{
  if(sql.includes('pg_advisory_xact_lock'))return [];
  if(sql.startsWith('SELECT run_id,request_fingerprint'))return [];
  if(sql.includes('active_revision'))return [{payload:cfg}];
  if(sql.startsWith('SELECT currency'))return [budget];
  if(sql.startsWith('UPDATE ytv_ai_test_v1.budgets SET reserved_micros=reserved_micros+')){if(budget.blocked||budget.reserved_micros+budget.settled_micros+a[1]>budget.limit_micros)return [];budget.reserved_micros+=a[1];return [{budget_id:a[0]}];}
  if(sql.startsWith('UPDATE ytv_ai_test_v1.budgets SET reserved_micros=reserved_micros-')){assert(budget.reserved_micros-a[1]+budget.settled_micros+a[2]<=budget.limit_micros,'production budgets_check');budget.reserved_micros-=a[1];budget.settled_micros+=a[2];return [];}
  if(sql.startsWith('UPDATE ytv_ai_test_v1.budgets SET blocked=true')){budget.blocked=true;return [];}
  if(sql.startsWith('INSERT INTO ytv_ai_test_v1.runs')){runs.set(a[0],{request_id:a[1],snapshot:JSON.parse(a[6])});return [];}
  if(sql.startsWith('INSERT INTO ytv_ai_test_v1.reservations')){reservations.set(a[0],{budget_id:a[1],amount_micros:a[2],state:'reserved',actual_micros:null});return [];}
  if(sql.startsWith('SELECT * FROM ytv_ai_test_v1.reservations'))return [reservations.get(a[0])];
  if(sql.startsWith('SELECT request_id,snapshot'))return [runs.get(a[0])];
  if(sql.startsWith('SELECT payload'))return results.has(a[0])?[{payload:results.get(a[0])}]:[];
  if(sql.startsWith('INSERT INTO ytv_ai_test_v1.results')){results.set(a[0],JSON.parse(a[1]));return [];}
  if(sql.startsWith("UPDATE ytv_ai_test_v1.reservations SET state='settled'")){assert(a[1]!==null&&a[1]<=reservations.get(a[0]).amount_micros,'production reservation guard');Object.assign(reservations.get(a[0]),{state:'settled',actual_micros:a[1]});return [];}
  if(sql.startsWith("UPDATE ytv_ai_test_v1.reservations SET state='uncertain'")){reservations.get(a[0]).state='uncertain';return [];}
  if(sql.startsWith('UPDATE ytv_ai_test_v1.runs SET status=')){Object.assign(runs.get(a[0]),{status:a[1],usage:JSON.parse(a[2])});return [];}
  if(sql.startsWith('SELECT status,usage'))return [runs.get(a[0])];
  throw Error('Unexpected fixture SQL: '+sql);
 };
 const store=createControlStore({role:'executor',transaction:fn=>fn({query})},registry),runner=createTaskRunner({registry,store});
 return {owner,registry,cfg,calls,budget,reservations,results,runs,store,run:request=>runner.run(request??req(),{runId:'synthetic-run',budgetId:'synthetic-shared-pool'})};
}
test('release preserves every active selection, caps and agent while declaring three web models',()=>{
 const c=captureRelease();assert.equal(release.configuration.activeProfile,'Preservado');
 assert(Object.values(release.configuration.profiles).flatMap(Object.values).every(s=>s.providerId!=='openai'));
 assert.deepEqual(Object.keys(release.openaiModels),['gpt-6.1-terra','gpt-6-luna','gpt-6.2-sol']);
 for(const m of Object.values(release.openaiModels))assert.deepEqual(m.capabilities,['text','json','vision']);
 assert.equal(release.runtimes.find(r=>r.id==='agent').adapters.openai,undefined);
 const signal=new AbortController().signal;
 assert(c.authorizeCredentialAccess({kind:'read-native-platform-provider-credential',runtimeId:'web',providerId:'openai',credentialRef:'env:OPENAI_API_KEY',signal}));
 assert(!c.authorizeCredentialAccess({kind:'read-native-platform-provider-credential',runtimeId:'agent',providerId:'openai',credentialRef:'env:OPENAI_API_KEY',signal}));
});
for(const [model,expected]of [['gpt-6.1-terra',1385],['gpt-6-luna',140],['gpt-6.2-sol',2770]])test(model+' quote before dispatch; measured cache + reasoning settles and releases surplus',async()=>{
 const h=rig(model);try{const admission=await h.store.admit(req(),{runId:'synthetic-run',budgetId:'synthetic-shared-pool'});assert.equal(h.calls.length,0);assert(h.budget.reserved_micros>expected&&h.budget.reserved_micros<3000000);
 const result=await h.registry.runPinned(admission.snapshot,req(),{runId:'synthetic-run',prepared:admission.prepared});assert.equal(result.usage.costMicros,expected);assert.equal(result.usage.outputTokens,100);assert.equal(result.usage.inputTokens,500);assert.equal(result.usage.estimated,false);
 const receipt=await h.store.reconcile('synthetic-run',{status:result.status,usage:result.usage,result});assert.equal(receipt.state,'settled');assert.equal(h.budget.reserved_micros,0);assert.equal(h.budget.settled_micros,expected);assert.equal(h.calls.length,1);
 }finally{await h.owner.stop();}
});
for(const [name,change]of [
 ['absent usage',r=>delete r.usage],['absent cache write detail',r=>delete r.usage.input_tokens_details.cache_write_tokens_details],
 ['new billable field',r=>r.usage.new_charge=5],['new nested field',r=>r.usage.output_tokens_details.new_tokens=1],
 ['invalid reasoning',r=>r.usage.output_tokens_details.reasoning_tokens=101],['inconsistent total',r=>r.usage.total_tokens=1],
 ['inconsistent cache',r=>r.usage.input_tokens_details.cached_tokens=900],['different model',r=>r.model='undeclared'],
 ['unknown tier',r=>r.service_tier='fast'],['malformed output',r=>r.output=[{type:'unexpected'}]]
])test(name+' settles the reserved quote with non-NULL cost',async()=>{
 const h=rig(undefined,change);try{const out=await h.run(),q=h.reservations.get('synthetic-run');assert.equal(out.accounting.state,'settled');assert.equal(q.state,'settled');assert.equal(q.actual_micros,q.amount_micros);assert.equal(out.result.usage.estimated,true);assert.equal(h.budget.reserved_micros,0);}finally{await h.owner.stop();}
});
test('absent credential rejects readiness; undeclared model rejected before metadata I/O',async()=>{
 const missing=rig('gpt-6.1-terra',()=>{},null);try{const c={runtimeId:'web',providerId:'openai',credentialRef:'env:OPENAI_API_KEY'};assert.equal(await missing.owner.checkCredential(c),false);await assert.rejects(async()=>missing.owner.checkModelAvailability({...c,model:'undeclared'}));assert.equal(missing.calls.length,0);}finally{await missing.owner.stop();}
 const good=rig();try{const metadata=await good.owner.checkModelAvailability({runtimeId:'web',providerId:'openai',credentialRef:'env:OPENAI_API_KEY',model:'gpt-6.1-terra'});assert.equal(metadata.generationVerified,false);assert.equal(metadata.exactModelMatch,true);assert.equal(good.calls.length,1);}finally{await good.owner.stop();}
});
test('optional absent OpenAI key permits Claude binding; OpenAI still fails closed',async()=>{
 const file=path.resolve(__dirname,'../../lib/ai/adapters/native-platform-bindings.cjs'),real=createRequire(file),entry={exports:{}};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:entry,AbortSignal,AbortController,Buffer,require:id=>id==='node:process'?{release:{name:'node'},env:{ANTHROPIC_API_KEY:'synthetic-claude'}}:id==='node:dns'?{lookup:()=>assert.fail('No DNS')}:real(id)});
 const b=entry.exports.createNativePlatformBindings({providerIds:['anthropic','openai'],optionalCredentialProviderIds:['openai'],authorizeCredentialAccess:()=>true,stopTimeoutMs:1000});
 try{const c={runtimeId:'web',signal:new AbortController().signal};assert.equal(await b.readCredential({...c,providerId:'anthropic',credentialRef:'env:ANTHROPIC_API_KEY'}),'synthetic-claude');await assert.rejects(b.readCredential({...c,providerId:'openai',credentialRef:'env:OPENAI_API_KEY'}),e=>e.code==='native_platform_credentials');}finally{await b.stop();}
});
test('shared readiness accepts dormant OpenAI without key, but isolates an active OpenAI profile',async()=>{
 const {harness,loadBootstrap}=require('./shared-runtime.test.cjs');
 const h=harness(),seen=[];
 h.state.head.profiles.other.summary={providerId:'anthropic',model:'fixture'};
 h.options.checkCredential=async c=>{seen.push(c.providerId);return c.providerId==='anthropic';};
 const ready=await loadBootstrap().createSharedRuntimeBootstrap(h.options).prepare();
 assert.deepEqual([...ready.readiness.providerIds],['anthropic']);assert(seen.every(id=>id==='anthropic'));
 h.state.head.profiles.other.summary={providerId:'openai',model:'fixture'};
 await loadBootstrap().createSharedRuntimeBootstrap(h.options).prepare();
 h.state.head.activeProfile='other';
 assert.equal((await loadBootstrap().createSharedRuntimeBootstrap(h.options).prepare()).readiness.providers.find(p=>p.providerId==='openai').status,'unavailable');
});
test('active Claude bootstraps with current storage guards and absent OPENAI_API_KEY',async()=>{
 const config=captureRelease(),file=path.resolve(__dirname,'../../lib/ai/adapters/native-platform-bindings.cjs'),real=createRequire(file),entry={exports:{}};
 const env={ANTHROPIC_API_KEY:'synthetic-claude'};assert.equal(Object.hasOwn(env,'OPENAI_API_KEY'),false);
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:entry,AbortSignal,AbortController,Buffer,require:id=>id==='node:process'?{release:{name:'node'},env}:id==='node:dns'?{lookup:()=>assert.fail('No DNS')}:real(id)});
 const bindings=entry.exports.createNativePlatformBindings({providerIds:['anthropic','openai'],optionalCredentialProviderIds:config.optionalCredentialProviderIds,authorizeCredentialAccess:config.authorizeCredentialAccess,stopTimeoutMs:1000});
 const {createNativeWebProviderOwner}=require('../../lib/ai/adapters/native-provider-owner.cjs');
 const owner=createNativeWebProviderOwner({stopTimeoutMs:1000,...Object.fromEntries(['anthropic','openai'].map(providerId=>[providerId,{...config.providers[providerId],credentialRef:providerId==='anthropic'?'env:ANTHROPIC_API_KEY':'env:OPENAI_API_KEY',readCredential:bindings.readCredential,resolveAddress:()=>assert.fail('No DNS')}]))});
 try{
  const {harness,loadBootstrap}=require('./shared-runtime.test.cjs'),h=harness(),seen=[],guards=require('./fixtures/operating-budget-guards.json'),budgetId='ytv-operating-models:2026-12';
  h.options.adapters=owner.adapters;h.options.checkCredential=async c=>{seen.push(c.providerId);return owner.checkCredential(c);};
  h.state.head.profiles={Claude:{summary:{providerId:'anthropic',model:release.modelIds[0]}},OpenAI:{summary:{providerId:'openai',model:'gpt-6-luna'}}};h.state.head.activeProfile='Claude';
  h.options.operatingBudget=release.operatingBudget;h.options.budgetBindings={summary:[release.operatingBudget.budgetId]};h.options.policies.summary.budget.currency='USD';
  const budget={budget_id:budgetId,currency:'USD',limit_micros:'30000000',reserved_micros:'0',settled_micros:'0',blocked:false,encumbered_micros:'0',alert_at_24_usd:false,settled_at_24_usd:false};
  h.state.executorQuery=async sql=>{
   if(sql.includes('current_database()'))return[h.state.executorRow];
   if(sql.includes('ensure_current_operating_model_budget_v1'))return[{budget_id:budgetId}];
   if(sql.includes('pg_catalog.pg_trigger'))return[{role_name:'ytv_ai_executor',native_month:'2026-12',status_read:true,status_write:false,guards}];
   if(sql.includes('operating_model_budget_status_v1')||sql.includes('FROM ytv_ai_test_v1.budgets'))return[budget];
   if(sql.includes('pg_advisory_xact_lock')||sql.includes('reservations'))return[];
   if(sql.includes('active_revision')||sql.includes('.revisions'))return[{payload:structuredClone(h.state.head)}];
   throw Error('Unexpected SQL: '+sql);
  };
  const ready=await loadBootstrap().createSharedRuntimeBootstrap(h.options).prepare();
  assert.deepEqual([...ready.readiness.providerIds],['anthropic']);assert(seen.length>0&&seen.every(id=>id==='anthropic'));assert.deepEqual([...ready.readiness.budgetIds],[budgetId]);assert.equal(h.state.dispatches.length,0);
  h.state.head.activeProfile='OpenAI';assert.equal((await loadBootstrap().createSharedRuntimeBootstrap(h.options).prepare()).readiness.providers.find(p=>p.providerId==='openai').status,'unavailable');
 }finally{await owner.stop();await bindings.stop();}
});
test('long context, mixed write lifetimes, rounding and unknown model pricing',()=>{
 for(const model of Object.keys(release.openaiModels)){
  const pricing=createOpenAIPricing(),request=req();request.messages[0].content[0].text='x'.repeat(140000);request.budget.maxCostMicros=3000000;
  const snapshot={providerId:'openai',model},payload=toResponse(request,model),quote=pricing.preflight({payload,request,snapshot});
  const response=wire(model);Object.assign(response.usage,{input_tokens:273000,output_tokens:100,total_tokens:273100,input_tokens_details:{cached_tokens:100000,cache_write_tokens:100000,cache_write_tokens_details:{ttl_30m_tokens:50000,ttl_12h_tokens:50000}}});
  const result=pricing.priceUsage({snapshot,quote,openai:{request:payload,response,toolUseObserved:false}});
  // 73K ordinary, 100K reads, 50K each write lifetime; long context applies to all.
  assert.equal(result.costMicros,model==='gpt-6.1-terra'?531750:model==='gpt-6-luna'?54175:1063500);
  assert.equal(result.estimated,false);assert.equal(result.reservationPolicyBreached,true);
  assert.doesNotThrow(()=>pricing.preflight({payload,request,snapshot}));
 }
 assert.throws(()=>createOpenAIPricing().preflight({payload:toResponse(req(),'unknown'),request:req(),snapshot:{providerId:'openai',model:'unknown'}}));
});
test('vision quote uses full input context; over-budget or tools reject without generation',async()=>{
 const h=rig();try{const request=req();request.messages[0].content.push({type:'image',url:'https://synthetic.invalid/thumbnail.png',mediaType:'image/png'});request.requiredCapabilities.push('vision');const snapshot=h.registry.resolve(h.cfg,request);const prepared=await h.registry.preparePinned(snapshot,request,{runId:'vision'});assert.equal(prepared.reservationMicros,2312500);request.budget.maxCostMicros=100;await assert.rejects(h.registry.preparePinned(snapshot,request,{runId:'low'}));assert.equal(h.calls.length,0);}finally{await h.owner.stop();}
});

for(const [model,expected] of [['gpt-6.1-terra',2308840],['gpt-6-luna',230884]])test(model+' thumbnail reservation fits the checked-in task ceiling before dispatch',async()=>{
 const h=rig(model);
 try{
  const taskType='public.thumbnail-review',request=req();
  request.taskType=taskType;
  request.budget={...release.policies[taskType].budget};
  request.requiredCapabilities=[...release.taskCatalog[taskType].capabilities];
  request.outputSchema={type:'object',properties:{es:{type:'string'},en:{type:'string'},rating:{type:'string',enum:['good','needs_improvement']}},required:['es','en','rating'],additionalProperties:false};
  request.messages[0].content.push({type:'image',url:'https://synthetic.invalid/thumbnail-1280x720.jpg',mediaType:'image/jpeg'});
  h.cfg.profiles.test[taskType]={providerId:'openai',model};
  const admission=await h.store.admit(request,{runId:'thumbnail',budgetId:'synthetic-shared-pool'});
  assert.equal(admission.snapshot.model,model);
  assert.equal(h.reservations.get('thumbnail').amount_micros,expected);
  assert(expected<request.budget.maxCostMicros);
  assert.equal(h.budget.reserved_micros,expected);
  assert.equal(h.calls.length,0);
 }finally{await h.owner.stop();}
});

test('measured overrun settles reservation, audits actual spend and replays without a process latch',async()=>{
 const h=rig(undefined,r=>{r.usage.input_tokens=20000;r.usage.total_tokens=20100;});
 try{const out=await h.run(),q=h.reservations.get('synthetic-run');assert.equal(out.accounting.state,'settled');assert.equal(out.result.usage.reservationPolicyBreached,true);assert.equal(out.result.usage.costMicros,20385);assert.equal(out.result.usage.estimated,false);assert(q.amount_micros<20385);assert.equal(q.actual_micros,q.amount_micros);assert.equal(h.budget.settled_micros,q.amount_micros);assert.equal(h.budget.reserved_micros,0);assert.equal(h.budget.blocked,false);
 assert.deepEqual(h.results.get('synthetic-run'),out.result);assert.deepEqual(h.runs.get('synthetic-run').usage,out.result.usage);
 assert.deepEqual(await h.store.reconcile('synthetic-run',{status:out.result.status,usage:out.result.usage,result:out.result}),{state:'settled',replay:true});assert.equal(h.budget.settled_micros,q.amount_micros);
 const altered=structuredClone(out.result);altered.usage.costMicros++;await assert.rejects(h.store.reconcile('synthetic-run',{status:altered.status,usage:altered.usage,result:altered}),{code:'uncertain'});
 for(const model of Object.keys(release.openaiModels)){const snapshot={...h.registry.resolve(h.cfg,req()),model};await h.registry.preparePinned(snapshot,req(),{runId:'after-overrun'});}
 await h.store.admit({...req(),requestId:'next'},{runId:'next',budgetId:'synthetic-shared-pool'});assert.equal(h.calls.length,1);
 }finally{await h.owner.stop();}
});

for(const model of ['gpt-6.1-terra','gpt-6-luna','gpt-6.2-sol'])test(model+' uses lowest reasoning for public and short JSON',()=>{
 const r=req();r.budget.maxOutputTokens=512;
 assert.equal(toResponse(r,model).reasoning.effort,model==='gpt-6.2-sol'?'low':'none');
 r.taskType='content.generate';r.requiredCapabilities.push('json');r.outputSchema={type:'object'};
 assert.equal(toResponse(r,model).reasoning.effort,model==='gpt-6.2-sol'?'low':'none');
 assert.equal(toResponse(r,model).max_output_tokens,512);
});
for(const missing of [false,true])test('incomplete reasoning-only response settles '+(missing?'quote':'measured usage'),async()=>{
 const h=rig(undefined,r=>{r.status='incomplete';r.incomplete_details={reason:'max_output_tokens'};r.output=[{type:'reasoning',summary:[]}];if(missing)delete r.usage;});
 try{const out=await h.run();assert.equal(out.result.status,'incomplete');assert.equal(out.accounting.state,'settled');assert.equal(h.budget.reserved_micros,0);assert.equal(out.result.usage.estimated,missing);assert(h.budget.settled_micros>0);}finally{await h.owner.stop();}
});

test('measured overrun at the monthly ceiling never exceeds 30 USD and rejects the next admission',async()=>{
 const h=rig(undefined,r=>{r.usage.input_tokens=20000;r.usage.total_tokens=20100;});
 try{const snapshot=h.registry.resolve(h.cfg,req()),prepared=await h.registry.preparePinned(snapshot,req(),{runId:'quote'});h.budget.settled_micros=30000000-prepared.reservationMicros;const out=await h.run();assert.equal(out.accounting.state,'settled');assert.equal(out.result.usage.costMicros,20385);assert.equal(h.budget.settled_micros,30000000);assert.equal(h.budget.blocked,false);assert.equal(h.budget.reserved_micros,0);
 await assert.rejects(h.store.admit({...req(),requestId:'next'},{runId:'next',budgetId:'synthetic-shared-pool'}),{code:'quota'});assert.equal(h.calls.length,1);
 }finally{await h.owner.stop();}
});

test('uncertain OpenAI overrun retains the reservation instead of settling',async()=>{
 const h=rig(undefined,r=>{r.usage.input_tokens=20000;r.usage.total_tokens=20100;});
 try{const request=req(),admission=await h.store.admit(request,{runId:'synthetic-run',budgetId:'synthetic-shared-pool'}),result=await h.registry.runPinned(admission.snapshot,request,{runId:'synthetic-run',prepared:admission.prepared});
 const receipt=await h.store.reconcile('synthetic-run',{status:'uncertain',usage:result.usage});assert.equal(receipt.state,'uncertain');assert.equal(h.budget.settled_micros,0);assert.equal(h.budget.reserved_micros,h.reservations.get('synthetic-run').amount_micros);assert.equal(h.budget.blocked,true);
 }finally{await h.owner.stop();}
});
