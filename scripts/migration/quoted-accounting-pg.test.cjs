'use strict';
// Actual native owner/HTTP adapter/registry/runner/store and unchanged budget
// triggers. Only HTTPS is simulated; SQL is confined to the 005 local fixture.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{createRequire}=require('node:module'),{randomUUID}=require('node:crypto');
const net=require('node:net'),connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){let o=args[0];if(Array.isArray(o))o=o[0];assert.equal(typeof o==='object'?o.host:args[1],'127.0.0.1');assert.equal(Number(typeof o==='object'?o.port:o),55765);return Reflect.apply(connect,this,args);};
const {Pool,Client}=require('pg'),{createRegistry}=require('../../contracts/ai/v1/core.cjs'),{createControlStore}=require('../../contracts/ai/v1/control-store.cjs'),{createTaskRunner}=require('../../contracts/ai/v1/task-runner.cjs');
const repo=path.resolve(__dirname,'../..'),fixture=path.resolve(repo,'../claude-005-accounting-fixture/data');
const base={host:'127.0.0.1',port:55765,user:'fixture_owner',password:'synthetic-unused',ssl:false,connectionTimeoutMillis:2000,statement_timeout:5000};
const admin=new Client({...base,database:'postgres'}),dbName='fixture005_'+randomUUID().replaceAll('-',''),pool=new Pool({...base,database:dbName,max:8});
const models=['claude-sonnet-4-6','claude-opus-4-8','claude-haiku-4-5-20251001'];
const tasks={'content.generate':models[0],'agent.blog.metadata':models[1],'public.seo-tip':models[2],'agent.blog.article':models[0],'public.thumbnail-review':models[2]};
let counts=0,generations=0,mode='exact',gate,started,waiting=0,budgetId,owner;const results=[];
const fake=()=>{const fetch=async(url,options)=>{
 const body=JSON.parse(options.body);let value;
 if(url.endsWith('/count_tokens')){counts++;value={input_tokens:830};}
 else{generations++;if(mode==='wait'){waiting++;if(waiting===3)started();await gate;}
  if(mode==='timeout'||mode==='cancel')await new Promise((resolve,reject)=>{const abort=()=>reject(Error('Synthetic abort'));if(options.signal.aborted)abort();else options.signal.addEventListener('abort',abort,{once:true});if(mode==='cancel')started();});
  const [input,output]=body.model===models[1]?[395,200]:body.model===models[2]?[316,151]:[830,126];
  value={model:body.model,stop_reason:'end_turn',content:[{type:'text',text:'Synthetic result'}],usage:{input_tokens:input,output_tokens:output,...(mode==='minimal'?{}:{cache_read_input_tokens:0,cache_creation_input_tokens:0})}};
  if(mode==='cache-bound')value.usage={input_tokens:830,output_tokens:126,cache_read_input_tokens:10,cache_creation_input_tokens:100,cache_creation:null};
 }
 const response=new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});Object.defineProperty(response,'url',{value:url});response.nativeClosed=async()=>{};return response;
 };fetch.stop=async()=>({drained:true,uncertain:false});return fetch;};
const file=path.join(repo,'lib/ai/adapters/native-provider-owner.cjs'),nativeRequire=createRequire(file),holder={exports:{}};
vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:holder,require:id=>id==='./anthropic-https.cjs'?{createAnthropicHttpsFetch:fake}:nativeRequire(id),AbortController,AbortSignal,structuredClone,setTimeout,clearTimeout,Buffer},{filename:file});
owner=holder.exports.createNativeWebProviderOwner({stopTimeoutMs:1000,anthropic:{models:Object.fromEntries(models.map(model=>[model,{verified:true,executors:['ai'],capabilities:['text','prompt_cache','vision']}])),credentialRef:'test:quoted-only',apiVersion:'2023-06-01',workspaceId:null,credentialTimeoutMs:1000,callTimeoutMs:5000,maxRequestBytes:16384,maxResponseBytes:16384,readCredential:()=> 'synthetic-only',resolveAddress:()=>assert.fail('No DNS'),requestReservation:{revision:holder.exports.WEB_RESERVATION_REVISION,pricingSelections:models.map(model=>({model,tariffRevision:'anthropic-public-2026-10-28',mode:'standard-global-direct',cacheWriteTtl:'5m'})),authorizeTokenCount:()=>true,authorizeCountedReservation:()=>true}}});
const registry=createRegistry();registry.register(owner.adapters[0]);
function database(role='executor'){return{role,controlSchema:'ytv_ai_v1',async transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SET LOCAL ROLE ytv_ai_'+role);const out=await fn({query:async(s,p)=>(await c.query(s,p)).rows});await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}};}
const store=createControlStore(database(),registry,{requireDispatchClaim:true}),runner=createTaskRunner({store,registry});
const request=(id,taskType='content.generate',deadlineMs=5000)=>({requestId:id,idempotencyKey:id,taskType,contractVersion:'1.0',inputVersion:'1',language:'es',instructions:'Synthetic only',instructionsVersion:'fixture-v1',messages:[{role:'user',content:[{type:'text',text:'Synthetic only'}]}],requiredCapabilities:['text'],toolPolicy:{allowed:[],maxCalls:0},budget:{currency:'USD',maxCostMicros:3000000,maxOutputTokens:1024,deadlineMs}});
const context=id=>({runId:id,budgetId,principalId:'synthetic'});
const stats=async()=>{const b=(await pool.query('SELECT * FROM ytv_ai_v1.budgets WHERE budget_id=$1',[budgetId])).rows[0];return{reserved:Number(b.reserved_micros),settled:Number(b.settled_micros),blocked:b.blocked,limit:Number(b.limit_micros)};};
const check=async(name,fn)=>{await fn();results.push({name,status:'PASS'});};
(async()=>{try{
 assert.deepEqual(process.argv.slice(2),['--synthetic']);await admin.connect();assert.equal((await admin.query('SHOW cluster_name')).rows[0].cluster_name,'codex-claude-005-synthetic-only');assert.equal(path.resolve((await admin.query('SHOW data_directory')).rows[0].data_directory),fixture);
 await admin.query('CREATE DATABASE '+dbName);
 for(const role of ['reader','activator','executor'])if(!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',['ytv_ai_'+role])).rowCount)await admin.query('CREATE ROLE ytv_ai_'+role+' NOLOGIN');
 await pool.query(fs.readFileSync(path.join(repo,'contracts/ai/v1/control-operational.sql'),'utf8').replace(/^CREATE ROLE .*;\r?\n/gm,''));
 for(const g of require('./fixtures/operating-budget-guards.json')){await pool.query(`CREATE FUNCTION ytv_ai_v1.${g.fn}() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $body$${g.body}$body$`);await pool.query(`CREATE TRIGGER ${g.name} BEFORE ${g.columns.length?'UPDATE OF '+g.columns.join(','):'INSERT OR UPDATE'} ON ytv_ai_v1.${g.table} FOR EACH ROW EXECUTE FUNCTION ytv_ai_v1.${g.fn}()`);}
 budgetId='ytv-operating-models:'+(await pool.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'Europe/Madrid','YYYY-MM') AS month")).rows[0].month;
 await pool.query("INSERT INTO ytv_ai_v1.budgets(budget_id,currency,limit_micros) VALUES($1,'USD',30000000)",[budgetId]);
 const config={contractVersion:'1.0',revision:'fixture005',fallback:'none',profiles:{default:Object.fromEntries(Object.entries(tasks).map(([task,model])=>[task,{providerId:'anthropic',model}]))},activeProfile:'default',exceptions:[]},activator=createControlStore(database('activator'),registry);
 await activator.publish(config,{actor:'synthetic'});await activator.activate(config.revision,{actor:'synthetic',reason:'Synthetic only'});
 await check('three observed completed token pairs settle exact tariffs, or measured-token bounds with missing metadata',async()=>{
  for(const variant of ['exact','minimal'])for(const [task,cost]of [['content.generate',4380],['agent.blog.metadata',6975],['public.seo-tip',1071]]){
   mode=variant;const q=request(variant+task,task),out=await runner.run(q,context(q.requestId));assert.equal(out.result.status,'completed');assert.equal(out.accounting.state,'settled');assert.equal(out.result.usage.costMicros,cost);assert.equal(out.result.usage.estimated,variant==='minimal');assert.equal((await stats()).reserved,0);
   const before=[counts,generations];assert.equal((await runner.run(q,context(q.requestId))).accounting.state,'settled');assert.deepEqual([counts,generations],before);
   assert.equal((await runner.retrieve(q,context(q.requestId))).result.usage.costMicros,cost);
  }
 });
 await check('missing cache TTL prices actual cache tokens at the 1h upper tariff, not the reserve',async()=>{
  mode='cache-bound';const q=request('cache');q.requiredCapabilities.push('prompt_cache');const out=await runner.run(q,context(q.requestId));assert.equal(out.accounting.state,'settled');assert.equal(out.result.usage.costMicros,4983);assert.equal(out.result.usage.estimated,true);assert.equal((await stats()).reserved,0);
 });
 await check('blog article timeout and caller cancellation without tokens settle the quoted 0.036945 USD',async()=>{
  for(const variant of ['timeout','cancel']){mode=variant;const q=request(variant,'agent.blog.article',variant==='timeout'?100:5000),controller=new AbortController();let dispatched;if(variant==='cancel')dispatched=new Promise(r=>{started=r;});const pending=runner.run(q,{...context(q.requestId),signal:controller.signal});if(dispatched){await dispatched;controller.abort();}const out=await pending;assert.equal(out.accounting.state,'settled',JSON.stringify(out));assert.equal(out.result.usage.costMicros,36945);assert.equal(out.result.usage.inputTokens,null);assert.equal(out.result.usage.estimated,true);assert.match(out.result.usage.priceVersion,/quote-interruption-v1$/);assert.equal((await stats()).reserved,0);assert.equal(out.result.error.code,variant==='timeout'?'deadline':'cancelled');}
 });
 await check('three concurrent generations hold three adapter quotes, with one count each and no redispatch on replay',async()=>{
  mode='wait';let release;gate=new Promise(r=>{release=r;});const dispatched=new Promise(r=>{started=r;});waiting=0;const before=counts,requests=[0,1,2].map(i=>request('parallel'+i)),pending=requests.map(q=>runner.run(q,context(q.requestId)));
  try{await dispatched;assert.equal((await stats()).reserved,3*36945);assert.equal(counts-before,3);const current=generations;assert.equal((await runner.run(requests[0],context(requests[0].requestId))).kind,'existing-run');assert.equal(generations,current);}finally{release();}
  for(const out of await Promise.all(pending))assert.equal(out.accounting.state,'settled');assert.equal((await stats()).reserved,0);
 });
 await check('thumbnail vision uses its context quote and a pre-cancelled request makes no reservation or generation',async()=>{
  mode='exact';const q=request('thumbnail','public.thumbnail-review');q.requiredCapabilities.push('vision');q.messages[0].content.push({type:'image',url:'https://synthetic.invalid/image.jpg',mediaType:'image/jpeg'});const before=counts;const out=await runner.run(q,context(q.requestId));assert.equal(out.accounting.state,'settled');assert.equal(out.result.usage.costMicros,1071);assert.equal(counts,before);
  const controller=new AbortController();controller.abort();const cancelled=request('before-dispatch');const calls=generations;await assert.rejects(runner.run(cancelled,{...context(cancelled.requestId),signal:controller.signal}),{code:'cancelled'});assert.equal(generations,calls);assert.equal((await stats()).reserved,0);
 });
 await check('unchanged 3 USD daily guard rejects a quote beyond headroom before generation; monthly cap remains 30 USD',async()=>{
  mode='exact';const before=generations;
  // A synthetic historical daily charge consumes all but 1 micro; actual
  // reservation triggers must reject the next 36,945 micro quote atomically.
  const spent=(await stats()).settled,fill=3000000-spent-1;
  await pool.query("INSERT INTO ytv_ai_v1.runs(run_id,request_id,task_type,request_fingerprint,revision,snapshot,status) VALUES('fill','fill','content.generate','synthetic','fixture005',$1::jsonb,'running')",[JSON.stringify(registry.resolve(config,request('fill')))]);
  await pool.query('UPDATE ytv_ai_v1.budgets SET reserved_micros=reserved_micros+$2 WHERE budget_id=$1',[budgetId,fill]);
  await pool.query("INSERT INTO ytv_ai_v1.reservations(run_id,budget_id,amount_micros,state) VALUES('fill',$1,$2,'reserved')",[budgetId,fill]);
  await store.reconcile('fill',{status:'completed',usage:{costMicros:fill,currency:'USD',priceVersion:'synthetic-fill',estimated:false}});
  const q=request('daily-denied');await assert.rejects(runner.run(q,context(q.requestId)),/daily reservation cap/);assert.equal(generations,before);assert.equal((await stats()).reserved,0);assert.equal((await stats()).limit,30000000);
 });
 console.log(JSON.stringify({status:'PASS',database:dbName,results},null,2));
}catch(error){console.error(JSON.stringify({status:'FAIL',results,error:error.stack},null,2));process.exitCode=1;}finally{await owner.stop();await pool.end();await admin.end();}})();
