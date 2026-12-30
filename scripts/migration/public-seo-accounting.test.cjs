'use strict';
// Real route -> getMessagesTask -> shared web bootstrap -> factory/facade ->
// registry/store/runner -> native owner -> HTTP adapter -> pricing/reconcile.
// Only external YouTube, quota, SQL storage and HTTPS are synthetic. No sockets.
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {createHash}=require('node:crypto');
const {harness,entries}=require('./shared-runtime.test.cjs'),{load}=require('./route-harness.cjs');
const model='claude-haiku-4-5-20251001',tasks=['public.seo-tip','public.thumbnail-review'];
const release=require('../../lib/ai/ytubviral-native-release.json');
const thumbnailCap=release.policies[tasks[1]].budget.maxOutputTokens;
async function exercise({trial=false,geo='not_available',minimal=false,stop='end_turn',selectedModel=model,responseModel=selectedModel,extraUsage={},requiredTokens=126,seoTokens=126,fence=null}={}){
 const h=harness(),runs=new Map(),reservations=new Map(),results=new Map(),calls=[];
 const ownerFile=path.resolve(__dirname,'../../lib/ai/adapters/native-provider-owner.cjs'),entry={exports:{}},nativeRequire=createRequire(ownerFile);
 const fakeFetch=()=>{const fetch=async(url,options)=>{
  const body=JSON.parse(options.body),count=url.endsWith('/count_tokens'),vision=body.messages.some(m=>m.content.some(p=>p.type==='image'));calls.push({count,body});
  const reason=(vision?requiredTokens:seoTokens)>body.max_tokens?'max_tokens':vision?stop:'end_turn';
  const value=count?{input_tokens:370}:{model:responseModel,stop_reason:reason,content:[{type:'text',text:reason!=='end_turn'?'{"es":"truncated':JSON.stringify(trial?{titles:['Tortilla de lacuna con cebolla','Cómo preparar la tortilla de lacuna','¿Queda jugosa la tortilla de lacuna?']}:{es:'Consejo sintético completo: aumenta el contraste del texto para que destaque en pantallas pequeñas.',en:'Complete synthetic tip: increase text contrast so it stands out on small screens.',...(vision?{rating:'good'}:{})})}],usage:{input_tokens:370,output_tokens:vision?(reason==='max_tokens'?body.max_tokens:requiredTokens):seoTokens,...(minimal?{}:{cache_read_input_tokens:0,cache_creation_input_tokens:0}),service_tier:'standard',inference_geo:geo,...extraUsage}};
  if(!count&&reason==='end_turn'&&fence)value.content[0].text=fence.leading+'```json'+fence.opening+value.content[0].text+'\n```';
  const response=new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});Object.defineProperty(response,'url',{value:url});response.nativeClosed=async()=>{};return response;
 };fetch.stop=async()=>({drained:true,uncertain:false});return fetch;};
 vm.runInNewContext(fs.readFileSync(ownerFile,'utf8'),{module:entry,require:id=>id==='./anthropic-https.cjs'?{createAnthropicHttpsFetch:fakeFetch}:nativeRequire(id),AbortController,AbortSignal,structuredClone,setTimeout,clearTimeout,Buffer},{filename:ownerFile});
 const owner=entry.exports.createNativeWebProviderOwner({stopTimeoutMs:500,anthropic:{models:{[selectedModel]:{verified:true,executors:['ai'],capabilities:['text','json','vision']}},credentialRef:'test:seo-accounting',apiVersion:'2023-06-01',workspaceId:null,credentialTimeoutMs:1000,callTimeoutMs:3000,maxRequestBytes:16384,maxResponseBytes:16384,readCredential:()=> 'synthetic-only',resolveAddress:()=>assert.fail('No DNS'),requestReservation:{revision:entry.exports.WEB_RESERVATION_REVISION,pricingSelections:[{model:selectedModel,tariffRevision:selectedModel===model?'anthropic-public-2026-10-28':'anthropic-public-2026-12-05',mode:'standard-global-direct',cacheWriteTtl:'5m'}],authorizeTokenCount:()=>true,authorizeCountedReservation:()=>true}}});
 const budget={budget_id:'synthetic-budget',currency:'USD',limit_micros:30000000,reserved_micros:0,settled_micros:0,blocked:false};
 h.state.budgets=[budget];h.state.head.profiles={default:Object.fromEntries(tasks.map(t=>[t,{providerId:'anthropic',model:selectedModel}]))};h.state.head.activeProfile='default';h.state.declarations=[{id:'web',contractVersions:['1.0'],adapters:{anthropic:'messages-v1'}}];
 Object.assign(h.options,{adapters:owner.adapters,taskCatalog:Object.fromEntries(tasks.map(t=>[t,{executor:'ai',runtimeIds:['web'],capabilities:['text','json',...(t===tasks[1]?['vision']:[])]}])),policies:Object.fromEntries(tasks.map(t=>[t,{...release.policies[t],budget:{...release.policies[t].budget,deadlineMs:3000}}])),budgetBindings:Object.fromEntries(tasks.map(t=>[t,['synthetic-budget']]))});
 // SQL-shaped memory boundary: the production control-store owns all accounting
 // decisions. This does not claim PostgreSQL concurrency/trigger coverage.
 h.state.executorQuery=async(sql,a=[])=>{
  if(sql.includes('current_database()'))return [h.state.executorRow];
  if(sql.includes('pg_advisory_xact_lock'))return [{locked:1}];
  if(sql.includes('active_revision')||sql.startsWith('SELECT payload FROM ytv_ai_test_v1.revisions'))return [{payload:structuredClone(h.state.head)}];
  if(sql.startsWith('SELECT run_id,request_fingerprint'))return [];
  if(sql.startsWith('SELECT')&&sql.includes('FROM ytv_ai_test_v1.budgets'))return [structuredClone(budget)];
  if(sql.startsWith('UPDATE ytv_ai_test_v1.budgets SET reserved_micros=reserved_micros+')){budget.reserved_micros+=a[1];return [{budget_id:budget.budget_id}];}
  if(sql.startsWith('UPDATE ytv_ai_test_v1.budgets SET reserved_micros=reserved_micros-')){budget.reserved_micros-=a[1];budget.settled_micros+=a[2];return [];}
  if(sql.startsWith('INSERT INTO ytv_ai_test_v1.runs')){runs.set(a[0],{run_id:a[0],request_id:a[1],task_type:a[2],snapshot:JSON.parse(a[6]),status:'running'});return [];}
  if(sql.startsWith('INSERT INTO ytv_ai_test_v1.reservations')){reservations.set(a[0],{run_id:a[0],budget_id:a[1],amount_micros:a[2],state:'reserved',actual_micros:null});return [];}
  if(sql.startsWith('SELECT * FROM ytv_ai_test_v1.reservations'))return [structuredClone(reservations.get(a[0]))];
  if(sql.startsWith('SELECT request_id,snapshot'))return [structuredClone(runs.get(a[0]))];
  if(sql.startsWith('SELECT payload FROM ytv_ai_test_v1.results'))return results.has(a[0])?[{payload:results.get(a[0])}]:[];
  if(sql.startsWith('INSERT INTO ytv_ai_test_v1.results')){results.set(a[0],JSON.parse(a[1]));return [];}
  if(sql.startsWith("UPDATE ytv_ai_test_v1.reservations SET state='settled'")){Object.assign(reservations.get(a[0]),{state:'settled',actual_micros:a[1]});return [];}
  if(sql.startsWith("UPDATE ytv_ai_test_v1.reservations SET state='uncertain'")){reservations.get(a[0]).state='uncertain';return [];}
  if(sql.startsWith('UPDATE ytv_ai_test_v1.runs SET status=')){Object.assign(runs.get(a[0]),{status:a[1],usage:JSON.parse(a[2])});return [];}
  throw Error('Unexpected synthetic SQL: '+sql);
 };
 try{
  const e=entries(h);await e.first.installSharedRuntime(h.options);
  if(trial){
   const route=load('app/api/public/titles/route.ts',{
    '@/lib/ai/public-seo-output.cjs':require('../../lib/ai/public-seo-output.cjs'),'@/lib/ai/task-runtime':e.task,
    '@/utils/prompts':load('utils/prompts.js'),'@/lib/public-title-limit':{reserveTitleTrial:async()=>true},
   },{AbortSignal});
   const response=await route.POST(new Request('https://synthetic.invalid/api/public/titles',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({topic:'Tortilla de lacuna',lang:'es'})}));
   return {status:response.status,body:await response.json(),calls,runs:[...runs.values()],results:[...results.values()],budget};
  }
  const route=load('app/api/youtube/seo-score-url/route.ts',{
  '@/lib/ai/public-seo-output.cjs':require('../../lib/ai/public-seo-output.cjs'),'next/server':{NextResponse:Response},'@/lib/ai/task-runtime':e.task,'@/lib/prisma':{prisma:{$queryRaw:async()=>[{hits:1}]}}},{process:{env:{YOUTUBE_API_KEY:'synthetic-only'}},fetch:async url=>{assert.equal(new URL(url).hostname,'www.googleapis.com');return Response.json({items:[{snippet:{title:'Synthetic educational video',description:'Synthetic description',tags:['synthetic'],thumbnails:{high:{url:'https://synthetic.invalid/thumbnail.jpg'}}},statistics:{viewCount:'100',likeCount:'8',commentCount:'2'},contentDetails:{duration:'PT2M'}}]});}});
  const response=await route.POST(new Request('https://synthetic.invalid/api/youtube/seo-score-url',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:'synthetic01'})}));assert.equal(response.status,200);
  assert.equal(calls.filter(c=>c.count).length,1);assert.equal(calls.filter(c=>!c.count).length,2);
  if(selectedModel===model)assert.deepEqual([...reservations.values()].map(q=>q.amount_micros).sort((a,b)=>a-b),[7045,250000+thumbnailCap*5]);
  assert.equal(runs.size,2);
  return {runs:[...runs.values()],results:[...results.values()],reservations:[...reservations.values()],budget,body:await response.json(),calls};
 }finally{assert.equal((await owner.stop()).drained,true);}
}
for(const leading of ['', '\n'])for(const opening of ['', '\n'])test('fenced SEO results retain raw payload and expose both insights: '+JSON.stringify({leading,opening}),async()=>{
 const out=await exercise({fence:{leading,opening}});assert.equal(out.results.length,2);
 for(const result of out.results){assert.equal(result.status,'completed');assert.equal(result.text,leading+'```json'+opening+JSON.stringify(result.data)+'\n```');}
 for(const key of ['ai_tip','thumbnail_quality'])assert(out.body.checklist.some(c=>c.key===key&&c.detail.es.includes('completo')&&c.detail.en.includes('Complete')));
 assert(out.reservations.every(q=>q.state==='settled'));assert.equal(out.budget.reserved_micros,0);
});
for(const geo of [null,'global','not_available'])for(const minimal of [false,true])test('SEO route settles Haiku geography '+geo+' with '+(minimal?'minimal':'complete')+' cache metadata',async()=>{
 const out=await exercise({geo,minimal});for(const run of out.runs){assert.equal(run.status,'completed');assert.equal(run.usage.costMicros,1000);assert.equal(run.usage.estimated,minimal);if(minimal)assert.match(run.usage.priceVersion,/:measured-token-upper-bound-v1$/);}
 assert(out.reservations.every(q=>q.state==='settled'&&q.actual_micros===1000));assert.equal(out.budget.reserved_micros,0);assert.equal(out.budget.settled_micros,2000);
});
test('truncated thumbnail remains incomplete and is excluded from UI but settles its measured tokens',async()=>{
 const out=await exercise({stop:'max_tokens',minimal:true}),thumbnail=out.runs.find(r=>r.task_type===tasks[1]);assert.equal(thumbnail.status,'incomplete');assert.equal(thumbnail.usage.costMicros,370+thumbnailCap*5);assert(out.reservations.every(q=>q.state==='settled'));assert.equal(out.budget.reserved_micros,0);assert.equal(out.body.checklist.some(c=>c.key==='thumbnail_quality'),false);assert.equal(out.body.checklist.some(c=>c.key==='ai_tip'),true);
});

for(const requiredTokens of [320,512])test('complete thumbnail beyond old 250-token cap reaches checklist and settles actual usage: '+requiredTokens,async()=>{
 // Token counts supplied by the synthetic transport, not measured provider samples.
 const out=await exercise({requiredTokens}),thumbnail=out.runs.find(r=>r.task_type===tasks[1]);
 assert.equal(thumbnail.status,'completed');assert.equal(thumbnail.usage.costMicros,370+requiredTokens*5);
 assert.equal(out.reservations.find(q=>q.run_id===thumbnail.run_id).state,'settled');
 assert.equal(out.budget.reserved_micros,0);assert(out.body.checklist.some(c=>c.key==='thumbnail_quality'&&c.detail.es.includes('completo')&&c.detail.en.includes('Complete')));
 const wire=out.calls.find(c=>!c.count&&c.body.messages[0].content.some(p=>p.type==='image')).body;
 assert.equal(wire.max_tokens,512);assert.match(wire.messages[0].content.find(p=>p.type==='text').text,/40 words/);
});
test('contrary geography, different model, unknown fees and missing tokens retain the quoted reservations',async()=>{
 for(const change of [{geo:'us'},{responseModel:'claude-sonnet-4-6'},{extraUsage:{new_billing_metric:1}},{extraUsage:{input_tokens:null}},{stop:'max_tokens',extraUsage:{new_billing_metric:1}}]){const out=await exercise(change);assert(out.runs.every(r=>r.usage.costMicros===null));assert(out.reservations.every(q=>q.state==='uncertain'));assert.equal(out.budget.reserved_micros,7045+250000+thumbnailCap*5);if(change.stop)assert.equal(out.runs.find(r=>r.task_type===tasks[1]).status,'incomplete');}
});

test('public trial settles usage without retaining the topic or generated content',async()=>{
 for(const change of [{},{geo:'us'},{seoTokens:210}]){
  const out=await exercise({trial:true,...change});
  assert.equal(out.calls.length,2);
  assert.equal(out.results.length,1);
  assert.doesNotMatch(JSON.stringify([out.results,out.runs]),/lacuna/);
  assert.equal(out.results[0].instructionsVersion,'public.title-trial-v1');
  if(change.geo||change.seoTokens){
   assert.equal(out.status,503);assert.equal(out.body.titles,undefined);
  }else{
   assert.equal(out.status,200);assert.equal(out.body.titles.length,3);
   assert.equal(out.budget.settled_micros,1000);assert.equal(out.budget.reserved_micros,0);
  }
 }
});

test('active Haiku 4.5 production payloads are byte-identical to c69a0b3c',async()=>{
 const out=await exercise();
 const digests=Object.fromEntries(out.calls.filter(call=>!call.count).map(({body})=>[
  body.max_tokens,createHash('sha256').update(JSON.stringify(body)).digest('hex'),
 ]));
 assert.deepEqual(digests,{
  200:'dcdbd25f509b2b70eb5bfa66f48d13fcdfb1fe088e8c65f265b116b15eadcf39',
  512:'c0d86bc2eaa3ad75e19fa2d0439349d0de64656f520348aca18d101f27b51f10',
 });
});

test('native reservation and generation agree on Haiku 5.5 output caps above the pilot truncation',async()=>{
 const out=await exercise({selectedModel:'claude-haiku-5-5',seoTokens:265,requiredTokens:540,geo:'global'});
 const wire=out.calls.filter(call=>!call.count).map(call=>call.body).sort((a,b)=>a.max_tokens-b.max_tokens);
 assert.deepEqual(wire.map(body=>body.max_tokens),[512,768]);
 assert(wire.every(body=>body.thinking.type==='disabled'));
 assert(out.runs.every(result=>result.status==='completed'));
 assert(out.reservations.every(row=>row.state==='settled'));
});
