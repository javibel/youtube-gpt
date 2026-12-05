'use strict';
// Real web owner, protocol adapter and pricing; only HTTPS is synthetic.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module'),assert=require('node:assert/strict'),test=require('node:test');
const file=path.resolve(__dirname,'../../lib/ai/adapters/native-provider-owner.cjs'),nativeRequire=createRequire(file),models=['claude-opus-4-8','claude-sonnet-4-6','claude-opus-4-6','claude-haiku-4-5-20251001'],haiku=models[3];
const models55=['claude-haiku-5-5','claude-sonnet-5-5','claude-opus-5-5'];
function fixture({consent=true,rejectCounter=false,usageChange=()=>{},countedInput=100}={}){
 const state={calls:[],reads:0,counts:0,authorizations:[]};
 const make=()=>{const fetch=async(url,options)=>{const payload=JSON.parse(options.body),count=url.endsWith('/count_tokens');state.calls.push({path:new URL(url).pathname,payload,body:options.body});const value=count?{input_tokens:countedInput}:{model:payload.model,stop_reason:'end_turn',content:[{type:'text',text:'Synthetic only'}],usage:{input_tokens:100,output_tokens:2,cache_read_input_tokens:0,cache_creation_input_tokens:0,server_tool_use:{web_search_requests:payload.tools?1:0,web_fetch_requests:0}}};if(!count)usageChange(value);const response=new Response(JSON.stringify(value),{status:count&&rejectCounter?400:200,headers:{'content-type':'application/json'}});Object.defineProperty(response,'url',{value:url});response.nativeClosed=async()=>{};return response;};fetch.stop=async()=>({drained:true,uncertain:false});return fetch;};
 const holder={exports:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:holder,Buffer,AbortController,AbortSignal,structuredClone,setTimeout,clearTimeout,require:id=>id==='./anthropic-https.cjs'?{createAnthropicHttpsFetch:make}:nativeRequire(id)},{filename:file});
 const catalog=[...models,...models55];
 const owner=holder.exports.createNativeWebProviderOwner({stopTimeoutMs:100,anthropic:{models:Object.fromEntries(catalog.map(m=>[m,{verified:true,executors:['ai'],capabilities:['text','vision','web_search']}])),credentialRef:'test:count-inputs',apiVersion:'2023-06-01',workspaceId:null,credentialTimeoutMs:1000,callTimeoutMs:1000,maxRequestBytes:16384,maxResponseBytes:16384,resolveAddress:()=>assert.fail('No DNS'),readCredential:()=>{state.reads++;return'synthetic-only';},requestReservation:{revision:holder.exports.WEB_RESERVATION_REVISION,pricingSelections:catalog.map(model=>({model,tariffRevision:models55.includes(model)?'anthropic-public-2026-12-05':'anthropic-public-2026-10-28',mode:'standard-global-direct',cacheWriteTtl:'5m'})),authorizeTokenCount:()=>{state.counts++;return true;},authorizeCountedReservation:c=>{state.authorizations.push(c);return consent;}}}});
 const request=(image=true)=>({requestId:'count-inputs-fixture',taskType:image?'public.thumbnail-review':'summary',contractVersion:'1.0',inputVersion:'1',language:'es',instructions:'Synthetic only',instructionsVersion:'fixture-v1',messages:[{role:'user',content:image?[{type:'image',url:'https://synthetic.invalid/image.jpg',mediaType:'image/jpeg'},{type:'text',text:'Synthetic thumbnail'}]:[{type:'text',text:'Synthetic text'}]}],requiredCapabilities:image?['text','vision']:['text'],toolPolicy:{allowed:[],maxCalls:0},budget:{currency:'USD',maxCostMicros:3000000,maxOutputTokens:250,deadlineMs:1000}});
 const invoke=(r=request(),model=haiku)=>owner.adapters[0].execute({request:r,snapshot:{providerId:'anthropic',model,adapterVersion:'messages-v1',credentialRef:'test:count-inputs'}});
 return{state,owner,request,invoke};
}
test('both declared Haiku thumbnail tasks use a context reservation and one unchanged image generation payload',async()=>{for(const task of['public.thumbnail-review','youtube.thumbnail-preview']){const f=fixture(),r=f.request();r.taskType=task;const result=await f.invoke(r);assert.equal(result.status,'completed');assert.equal(result.usage.costMicros,110);assert.match(result.usage.priceVersion,/vision-context-200000/);assert.deepEqual(f.state.calls.map(c=>c.path),['/v1/messages']);assert.equal(f.state.calls[0].payload.messages[0].content[0].source.type,'url');assert.equal(f.state.counts,0);assert.equal(f.state.authorizations[0].reservationBasis,'haiku-vision-context-200000');assert.equal((await f.owner.stop()).drained,true);}});
test('the full-context reserve must fit the existing per-request budget before credential access',async()=>{for(const amount of[251249,251250]){const f=fixture(),r=f.request();r.budget.maxCostMicros=amount;const result=await f.invoke(r);assert.equal(result.status,amount===251250?'completed':'failed');if(amount===251249){assert.equal(result.error.code,'quota');assert.equal(result.usage.costMicros,0);assert.equal(f.state.reads,0);assert.equal(f.state.calls.length,0);}await f.owner.stop();}});
test('vision scope cannot select a different model,task or a server tool',async()=>{for(const change of['model','task','tool']){const f=fixture(),r=f.request();if(change==='task')r.taskType='summary';if(change==='tool'){r.requiredCapabilities.push('web_search');r.toolPolicy={allowed:['web_search'],maxCalls:1};}const result=await f.invoke(r,change==='model'?models[0]:haiku);assert.equal(result.status,'failed');assert.equal(result.error.code,'capability');assert.equal(f.state.reads,0);assert.equal(f.state.calls.length,0);await f.owner.stop();}});
test('a denied vision reservation never reads credentials or calls either endpoint',async()=>{const f=fixture({consent:false}),result=await f.invoke();assert.equal(result.error.code,'permissions');assert.equal(f.state.calls.length,0);assert.equal(f.state.reads,0);assert.equal(f.state.counts,0);await f.owner.stop();});
test('plain text keeps counting then generating on each of the four preserved models',async()=>{for(const model of models){const f=fixture(),result=await f.invoke(f.request(false),model);assert.equal(result.status,'completed');assert.deepEqual(f.state.calls.map(c=>c.path),['/v1/messages/count_tokens','/v1/messages']);assert.equal(f.state.counts,1);await f.owner.stop();}});
test('all Claude 4.x wire bodies remain byte-identical with history, cache and search',async()=>{
 for(const model of models){
  const f=fixture(),request=f.request(false);
  request.messages.unshift({role:'user',content:[{type:'text',text:'Question'}]},{role:'assistant',content:[{type:'text',text:'Answer'}]});
  request.requiredCapabilities.push('prompt_cache','web_search');
  request.toolPolicy={allowed:['web_search'],maxCalls:1};
  assert.equal((await f.invoke(request,model)).status,'completed');
  const messages=[{role:'user',content:[{type:'text',text:'Question'}]},{role:'assistant',content:[{type:'text',text:'Answer'}]},{role:'user',content:[{type:'text',text:'Synthetic text'}]}];
  const system=[{type:'text',text:'Synthetic only',cache_control:{type:'ephemeral'}}];
  assert.equal(f.state.calls[0].body,JSON.stringify({model,messages,system}));
  assert.equal(f.state.calls[1].body,JSON.stringify({model,max_tokens:250,messages,stream:false,service_tier:'standard_only',
   ...(model===haiku?{}:{inference_geo:'global'}),system,tools:[{type:'web_search_20250305',name:'web_search',max_uses:1}]}));
  await f.owner.stop();
 }
});
test('5.5 sends the permitted thinking shape and consumes only text blocks',async()=>{
 for(const [index,model] of models55.entries()){
  const f=fixture({usageChange:m=>{m.content=[{type:'thinking',thinking:'',signature:'fixture'},{type:'text',text:'A'},{type:'redacted_thinking'},{type:'text',text:'B'}];}});
  const result=await f.invoke(f.request(false),model);
  assert.equal(result.status,'completed');assert.equal(result.text,'A\nB');
  assert.match(result.usage.priceVersion,/^anthropic-public-2026-12-05/);
  const {payload}=f.state.calls[1];
  assert.deepEqual(payload.thinking,{type:['disabled','between_tools','adaptive'][index]});
  assert.deepEqual(payload.output_config,{effort:'low'});
  assert.equal(payload.max_tokens,250);
  for(const key of ['temperature','top_p','top_k','tool_choice','fallbacks'])assert.equal(payload[key],undefined);
  await f.owner.stop();
 }
});
test('thinking-only exhaustion and refusals retain usage and discard partial output',async()=>{
 for(const [stop,expected] of [['max_tokens','incomplete'],['refusal','refused']]){
  for(const withPartialText of [false,true]){
   const f=fixture({usageChange:m=>{m.stop_reason=stop;m.content=[{type:'thinking',thinking:''},...(withPartialText?[{type:'text',text:'discard'}]:[])];m.stop_details={category:'fixture',explanation:'discard'};}});
   const result=await f.invoke(f.request(false),models55[2]);
   assert.equal(result.status,expected);assert.equal(result.text,'');assert.equal(result.data,null);
   assert.equal(result.usage.outputTokens,2);assert.equal(f.state.calls.length,2);
   assert.doesNotMatch(JSON.stringify(result),/discard/);
   await f.owner.stop();
  }
 }
});
test('Haiku uses the full prompt including cache for both reservation and settlement tiers',async()=>{
 for(const [countedInput,cacheRead,cost] of [[47952,99900,1010],[47953,99901,5051]]){
  const f=fixture({countedInput,usageChange:m=>{m.usage.cache_read_input_tokens=cacheRead;}});
  const request=f.request(false);
  request.budget.maxCostMicros=12700;
  const result=await f.invoke(request,models55[0]);
  if(cacheRead===99901){
   assert.equal(result.error.code,'quota');assert.equal(f.state.calls.length,1);
   request.budget.maxCostMicros=68000;
   assert.equal((await f.invoke(request,models55[0])).usage.costMicros,cost);
  }else assert.equal(result.usage.costMicros,cost);
  await f.owner.stop();
 }
});
test('5.5 thumbnail fixture is identical embedded PNG in counter and generation',async()=>{
 for(const model of models55){
  const f=fixture(),request=f.request();
  request.instructionsVersion='synthetic-v1';
  request.taskType='youtube.thumbnail-review';
  request.budget.maxCostMicros=500000;
  request.messages[0].content[0].url='https://synthetic.invalid/ai-benchmark/clear-v1.png';
  const result=await f.invoke(request,model);
  assert.equal(result.status,'completed');
  const source=f.state.calls[0].payload.messages[0].content[0].source;
  assert.equal(source.type,'base64');
  assert.deepEqual(source,f.state.calls[1].payload.messages[0].content[0].source);
  assert.deepEqual(Buffer.from(source.data,'base64'),fs.readFileSync('public/ai-benchmark/clear-v1.png'));
  await f.owner.stop();
 }
});
test('private benchmark legacy reference keeps its URL request, without extending general legacy admission',async()=>{
 const f=fixture(),request=f.request();
 request.taskType='youtube.thumbnail-review';
 request.budget.maxCostMicros=500000;
 request.messages[0].content[0].url='https://synthetic.invalid/ai-benchmark/clear-v1.png';
 assert.equal((await f.invoke(request)).error.code,'capability');
 request.instructionsVersion='synthetic-v1';
 const result=await f.invoke(request);
 assert.equal(result.status,'completed');
 assert.equal(f.state.calls.length,1);
 assert.deepEqual(f.state.calls[0].payload.messages[0].content[0].source,{type:'url',url:'https://synthetic.invalid/ai-benchmark/clear-v1.png'});
 assert.equal(f.state.authorizations[0].reservationBasis,'haiku-benchmark-vision-context-200000');
 await f.owner.stop();
});
test('Sonnet 5.5 web search uses the bounded 20260209 direct tool with citations',async()=>{
 const f=fixture({usageChange:m=>{m.content[0].citations=[{type:'web_search_result_location',url:'https://synthetic.invalid/item',title:'Fixture source'}];}}),request=f.request(false);
 request.requiredCapabilities.push('web_search');
 request.toolPolicy={allowed:['web_search'],maxCalls:1};
 const result=await f.invoke(request,models55[1]);
 assert.equal(result.status,'completed');assert.equal(result.usage.costMicros,10220);
 assert.deepEqual(result.sources,[{url:'https://synthetic.invalid/item',title:'Fixture source'}]);
 assert.equal(f.state.calls[0].payload.tools,undefined);
 assert.deepEqual(f.state.calls[1].payload.tools,[{type:'web_search_20260209',name:'web_search',max_uses:1,allowed_callers:['direct']}]);
 await f.owner.stop();
});
test('server tools stay in generation and are excluded from the counter grammar with an explicit estimate scope',async()=>{const f=fixture(),r=f.request(false);r.requiredCapabilities.push('web_search');r.toolPolicy={allowed:['web_search'],maxCalls:1};const result=await f.invoke(r,models[1]);assert.equal(result.status,'completed');assert.equal(result.usage.costMicros,10330);assert.equal(f.state.calls[0].payload.tools,undefined);assert.equal(f.state.calls[1].payload.tools[0].type,'web_search_20250305');assert.equal(f.state.authorizations[0].reservationBasis,'counted-double-plus4096');await f.owner.stop();});
test('a rejected count grammar is a local zero-cost invalid-format failure and never generates',async()=>{const f=fixture({rejectCounter:true}),result=await f.invoke(f.request(false));assert.equal(result.error.code,'invalid_format');assert.equal(result.usage.costMicros,0);assert.equal(result.usage.priceVersion,'not-dispatched-v1');assert.deepEqual(f.state.calls.map(c=>c.path),['/v1/messages/count_tokens']);await f.owner.stop();});
test('unpriced or over-context measured vision usage stays unknown and latches the owner closed',async()=>{const f=fixture({usageChange:m=>{m.usage.input_tokens=200001;}}),result=await f.invoke();assert.equal(result.usage.costMicros,null);const before=f.state.calls.length,next=await f.invoke();assert.equal(next.status,'failed');assert.equal(f.state.calls.length,before);await f.owner.stop();});
test('the actual release authorizes only the declared vision basis and counter scope, with all models and budgets preserved',()=>{
 const releaseFile=path.resolve(__dirname,'../../lib/ai/ytubviral-native-release.cjs'),holder={exports:{}};let captured;
 vm.runInNewContext(fs.readFileSync(releaseFile,'utf8'),{module:holder,Buffer,AbortSignal,require:id=>id==='./platform-web-host-registration.cjs'?{getOriginalPlatformWebHostFactory:()=>null,registerOriginalNativePlatformWebHostConfiguration:c=>{captured=c;}}:createRequire(releaseFile)(id)},{filename:releaseFile});holder.exports.registerYTubViralNativeRelease({getAdministrativeActor:()=>assert.fail('No actor read')});
 const policy=captured.deployment.runtime.operatingBudget;assert.equal(policy.monthlyLimitMicros,30000000);assert.equal(policy.dailyLimitMicros,3000000);assert.equal(policy.alertAtMonthlyMicros,24000000);assert.deepEqual(Object.keys(captured.providers.anthropic.models).sort(),[...models,...models55].sort());
 const cap=captured.providers.anthropic.requestReservation,context={runtimeId:'web',providerId:'anthropic',credentialRef:'env:ANTHROPIC_API_KEY',model:haiku,signal:new AbortController().signal,account:{apiVersion:'2023-06-01',workspaceId:null},reservationRevision:cap.revision,reservationBasis:'haiku-vision-context-200000',taskType:'public.thumbnail-review',payloadDigest:'a'.repeat(64),requestId:'synthetic-only',maxCostMicros:3000000,maxOutputTokens:250,maxToolCalls:0};assert.equal(cap.authorizeCountedReservation(context),true);
 for(const change of[{reservationBasis:'other'},{taskType:'content.generate'},{model:models[0]},{maxToolCalls:1},{maxCostMicros:3000001},{reservationRevision:'stale'}])assert.equal(cap.authorizeCountedReservation({...context,...change}),false);
 assert.equal(cap.authorizeTokenCount({...context,operation:'count-input-tokens',countingScope:'messages-and-system'}),true);assert.equal(cap.authorizeTokenCount({...context,operation:'count-input-tokens'}),false);
});
