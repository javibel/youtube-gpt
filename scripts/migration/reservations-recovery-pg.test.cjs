'use strict';
// Opt-in, disposable local PostgreSQL only. Never loads environment credentials.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const net=require('node:net'),connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){let o=args[0];if(Array.isArray(o))o=o[0];assert.equal(typeof o==='object'?o.host:args[1],'127.0.0.1');assert.equal(Number(typeof o==='object'?o.port:o),55764);return Reflect.apply(connect,this,args);};
const {Pool,Client}=require('pg');
const {createRegistry}=require('../../contracts/ai/v1/core.cjs');
const {createControlStore}=require('../../contracts/ai/v1/control-store.cjs');
const {createTaskRunner}=require('../../contracts/ai/v1/task-runner.cjs');
const {createAnthropicAdapter}=require('../../lib/ai/adapters/anthropic.cjs');
const {createOpenAIAdapter}=require('../../lib/ai/adapters/openai.cjs');
const repo=path.resolve(__dirname,'../..'),fixture=path.resolve(repo,'../claude-004-reservations-fixture/data');
const base={host:'127.0.0.1',port:55764,user:'fixture_owner',password:'synthetic-unused',ssl:false,connectionTimeoutMillis:2000,statement_timeout:5000};
const admin=new Client({...base,database:'postgres'}),dbName='fixture004_'+randomUUID().replaceAll('-','');
const pool=new Pool({...base,database:dbName,max:6}),results=[];
let budgetId,mode='success',executions=0;
const registry=createRegistry();
registry.register({providerId:'fixture',adapterVersion:'v1',enabled:true,credentialRef:'test:only',models:{model:{verified:true,executors:['ai'],capabilities:['text']}},execute:async()=>{
 executions++;
 if(mode==='unknown')throw Error('Synthetic remote outcome lost');
 if(mode==='timeout')return new Promise(()=>{});
 return ['failed','paid-failed'].includes(mode)?{status:'failed',error:{code:'configuration',message:'Synthetic failure'},usage:{costMicros:mode==='failed'?0:7,currency:'USD',priceVersion:mode==='failed'?'not-dispatched-v1':'synthetic-rate-v1',estimated:false}}:
 {status:'completed',text:'Synthetic',usage:{costMicros:7,currency:'USD',priceVersion:'synthetic-rate-v1',estimated:false}};
}});
function database(role='executor'){return {role,controlSchema:'ytv_ai_v1',async transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SET LOCAL ROLE ytv_ai_'+role);const out=await fn({query:async(s,p)=>(await c.query(s,p)).rows});await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}};}
const store=createControlStore(database(),registry,{requireDispatchClaim:true}),legacy=createControlStore(database(),registry);
const runner=createTaskRunner({store,registry});
const request=(id,deadlineMs=30000)=>({contractVersion:'1.0',requestId:id,taskType:'summary',inputVersion:'1.0',instructionsVersion:'fixture-v1',instructions:'Synthetic',language:'es',messages:[{role:'user',content:[{type:'text',text:'Synthetic'}]}],requiredCapabilities:['text'],toolPolicy:{allowed:[],maxCalls:0},budget:{currency:'USD',maxCostMicros:100,maxOutputTokens:10,deadlineMs}});
const context=id=>({runId:id,budgetId,principalId:'synthetic'});
const stats=async()=>{const b=(await pool.query('SELECT * FROM ytv_ai_v1.budgets WHERE budget_id=$1',[budgetId])).rows[0];return {reserved:Number(b.reserved_micros),settled:Number(b.settled_micros),limit:Number(b.limit_micros),blocked:b.blocked};};
const sweep=()=>store.releaseExpiredUndispatched({budgetId});
const pause=()=>new Promise(r=>setTimeout(r,25));
async function check(name,fn){await fn();results.push({name,status:'PASS'});}
(async()=>{try{
 assert.deepEqual(process.argv.slice(2),['--synthetic']);await admin.connect();
 assert.equal((await admin.query('SHOW cluster_name')).rows[0].cluster_name,'codex-claude-004-synthetic-only');
 assert.equal(path.resolve((await admin.query('SHOW data_directory')).rows[0].data_directory),fixture);
 await admin.query('CREATE DATABASE '+dbName);
 let schema=fs.readFileSync(path.join(repo,'contracts/ai/v1/control-operational.sql'),'utf8');
 for(const role of ['reader','activator','executor']){if(!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',['ytv_ai_'+role])).rowCount)await admin.query('CREATE ROLE ytv_ai_'+role+' NOLOGIN');}
 schema=schema.replace(/^CREATE ROLE .*;\r?\n/gm,'');await pool.query(schema);
 // Install the reviewed trigger bodies, unchanged; catalog guards remain active.
 for(const g of require('./fixtures/operating-budget-guards.json')){
  await pool.query(`CREATE FUNCTION ytv_ai_v1.${g.fn}() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $body$${g.body}$body$`);
  const event=g.columns.length?'UPDATE OF '+g.columns.join(','):'INSERT OR UPDATE';
  await pool.query(`CREATE TRIGGER ${g.name} BEFORE ${event} ON ytv_ai_v1.${g.table} FOR EACH ROW EXECUTE FUNCTION ytv_ai_v1.${g.fn}()`);
 }
 budgetId='ytv-operating-models:'+(await pool.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'Europe/Madrid','YYYY-MM') AS month")).rows[0].month;
 await pool.query('INSERT INTO ytv_ai_v1.budgets(budget_id,currency,limit_micros) VALUES($1,\'USD\',30000000)',[budgetId]);
 const activator=createControlStore(database('activator'),registry),configuration={contractVersion:'1.0',revision:'synthetic-v1',fallback:'none',profiles:{default:{summary:{providerId:'fixture',model:'model'}}},activeProfile:'default',exceptions:[]};
 await activator.publish(configuration,{actor:'synthetic'});await activator.activate(configuration.revision,{actor:'synthetic',reason:'Synthetic only'});
 await check('expired abandoned versioned reservation releases once; daily and monthly usage exclude it; replay cannot execute',async()=>{
  const q=request('abandoned',1);await store.admit(q,context(q.requestId));await pause();assert.equal((await stats()).reserved,100);
  assert.deepEqual(await sweep(),{released:1,releasedMicros:100});assert.deepEqual(await sweep(),{released:0,releasedMicros:0});assert.equal((await stats()).reserved,0);
  const daily=(await pool.query("SELECT sum(CASE WHEN state='settled' THEN actual_micros ELSE amount_micros END) AS amount FROM ytv_ai_v1.reservations WHERE budget_id=$1",[budgetId])).rows[0];assert.equal(Number(daily.amount),0);
  const before=executions;assert.equal((await runner.run(q,context(q.requestId))).kind,'existing-run');assert.equal(executions,before);
  await assert.rejects(store.claimDispatch(q,{...context(q.requestId),dispatchDigest:'a'.repeat(64)}),{code:'permissions'});
 });
 await check('preflight failure and cancellation after admission settle zero; normal result settles exact cost',async()=>{
  mode='failed';assert.equal((await runner.run(request('failed'),context('failed'))).accounting.state,'settled');assert.equal((await stats()).reserved,0);
  const controller=new AbortController(),wrapped={...store,admit:async(...args)=>{const a=await store.admit(...args);controller.abort();return a;}};
  const before=executions;const out=await createTaskRunner({store:wrapped,registry}).run(request('cancel'),{...context('cancel'),signal:controller.signal});assert.equal(out.result.status,'cancelled');assert.equal(out.accounting.state,'settled');assert.equal(executions,before);
  mode='paid-failed';const paid=await runner.run(request('paid-failed'),context('paid-failed'));assert.equal(paid.result.status,'failed');assert.equal(paid.accounting.state,'settled');
  await runner.run(request('paid-failed'),context('paid-failed'));assert.equal((await stats()).settled,7);
  mode='success';await runner.run(request('success'),context('success'));const b=await stats();assert.equal(b.reserved,0);assert.equal(b.settled,14);
  const row=(await pool.query("SELECT dispatch_digest FROM ytv_ai_v1.runs WHERE run_id='success'")).rows[0];assert.match(row.dispatch_digest,/^[a-f0-9]{64}$/);
 });
 await check('legacy NULL dispatch, active lease, unknown failure and dispatched timeout remain charged as reservations',async()=>{
  await legacy.admit(request('legacy',1),context('legacy'));await store.admit(request('active'),context('active'));
  mode='unknown';await runner.run(request('unknown'),context('unknown'));
  mode='timeout';await runner.run(request('timeout',20),context('timeout'));await pause();
  const before=await stats();assert.deepEqual(await sweep(),{released:0,releasedMicros:0});assert.deepEqual(await stats(),before);assert.equal(before.reserved,400);
 });
 await check('concurrent sweeps release once and preserve settled balances and limit',async()=>{
  const before=await stats();await store.admit(request('parallel',1),context('parallel'));await pause();
  const both=await Promise.all([sweep(),sweep()]);assert.equal(both.reduce((n,x)=>n+x.released,0),1);assert.deepEqual(await stats(),before);
 });
 await check('claim wins race: sweep skips locked reservation and cannot release a dispatched run',async()=>{
  const q=request('claimed',1);await store.admit(q,context(q.requestId));const c=await pool.connect();
  try{await c.query('BEGIN');await c.query("SELECT * FROM ytv_ai_v1.reservations WHERE run_id='claimed' FOR UPDATE");await pause();assert.equal((await sweep()).released,0);
   await c.query("UPDATE ytv_ai_v1.runs SET dispatch_digest=$1,dispatched_at=clock_timestamp() WHERE run_id='claimed'",['b'.repeat(64)]);await c.query('COMMIT');assert.equal((await sweep()).released,0);
  }finally{await c.query('ROLLBACK');c.release();}
 });
 await check('sweep wins race: waiting claim cannot execute a settled expired lease',async()=>{
  const q=request('sweep-first',1);await store.admit(q,context(q.requestId));await pause();
  const results=await Promise.allSettled([sweep(),store.claimDispatch(q,{...context(q.requestId),dispatchDigest:'c'.repeat(64)})]);
  assert.equal(results[1].status,'rejected');assert(['deadline','permissions'].includes(results[1].reason.code));await sweep();
  assert.equal((await pool.query("SELECT state FROM ytv_ai_v1.reservations WHERE run_id='sweep-first'")).rows[0].state,'settled');
 });
 await check('fresh admission remains expired after quota rejection elsewhere; blocked flag is preserved',async()=>{
  const q=request('blocked-expired',1);await store.admit(q,context(q.requestId));await pause();await pool.query('UPDATE ytv_ai_v1.budgets SET blocked=true WHERE budget_id=$1',[budgetId]);
  assert.equal((await sweep()).released,1);await assert.rejects(store.admit(request('denied'),context('denied')),{code:'quota'});assert.equal((await stats()).blocked,true);
 });
 await check('reader cannot sweep; malformed lease is retained',async()=>{
  await assert.rejects(createControlStore(database('reader'),registry).releaseExpiredUndispatched({budgetId}),{code:'permissions'});
  await pool.query("UPDATE ytv_ai_v1.runs SET usage='{\"reservationLease\":{\"version\":1,\"deadlineMs\":\"bad\"}}'::jsonb WHERE run_id='legacy'");assert.equal((await sweep()).released,0);
 });
 await check('both adapters expose exact zero when cancelled after preflight before transport',async()=>{
  for(const create of [createAnthropicAdapter,createOpenAIAdapter]){const c=new AbortController();let calls=0;
   const adapter=create({models:{model:{verified:true,executors:['ai'],capabilities:['text']}},credentialRef:'test:only',transport:{create:async()=>{calls++;throw Error('must not dispatch');}},preflight:async()=>{c.abort();return {upperBoundMicros:1,currency:'USD',priceVersion:'synthetic'};}});
   const out=await adapter.execute({request:request('adapter'),snapshot:{model:'model'},signal:c.signal});assert.equal(out.usage.costMicros,0);assert.equal(out.status,'cancelled');assert.equal(calls,0);
  }
 });
 // Delivered production SQL is deliberately NOT executed, even on this fixture.
 assert(fs.readFileSync(path.resolve(repo,'../../outputs/reservations-diagnostic.sql'),'utf8').includes('legacy-dispatch-unknown'));
 console.log(JSON.stringify({status:'PASS',scope:'isolated native PostgreSQL, actual store/runner and reviewed triggers; no production SQL executed',database:dbName,results},null,2));
}catch(error){console.error(JSON.stringify({status:'FAIL',results,error:error.stack},null,2));process.exitCode=1;}finally{await pool.end();await admin.end();}})();
