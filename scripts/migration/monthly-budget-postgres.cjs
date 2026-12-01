'use strict';
// Dedicated disposable local fixture only. No environment credentials or remote sockets.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),net=require('node:net');
const root=path.resolve(__dirname,'../../../..'),fixture=path.join(root,'work/claude-007-budget-fixture');
const {Client}=require('pg'),{captureOperatingBudget}=require('../../contracts/ai/v1/operating-budget.cjs'),release=require('../../lib/ai/ytubviral-native-release.json');
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){let o=args[0];if(Array.isArray(o))o=o[0];assert.equal(typeof o==='object'?o.host:args[1],'127.0.0.1');assert.equal(Number(typeof o==='object'?o.port:o),55767);return Reflect.apply(connect,this,args);};
const base={host:'127.0.0.1',port:55767,password:'codex-007-local-only',connectionTimeoutMillis:3000,statement_timeout:10000};
const client=(user,database='neondb')=>new Client({...base,user,database});
const admin=client('fixture_admin','postgres'),owner=client('neondb_owner'),results=[];
const sql=fs.readFileSync(path.join(root,'outputs/monthly-budget-migration.sql'),'utf8'),guard=captureOperatingBudget(release.operatingBudget,release.budgetBindings,release.policies);
assert.equal(sql.replace(/\r\n/g,'\n'),fs.readFileSync(path.resolve(__dirname,'../../prisma/monthly-budget-migration.sql'),'utf8').replace(/\r\n/g,'\n'));
const query='SELECT ytv_ai_v1.ensure_current_operating_model_budget_v1() AS budget_id';
const id=m=>'ytv-operating-models:'+m;
const rows=async()=> (await owner.query('SELECT * FROM ytv_ai_v1.budgets ORDER BY budget_id')).rows;
const check=async(name,fn)=>{await fn();results.push({name,status:'PASS'});};
async function concurrent(n=12){const clients=Array.from({length:n},()=>client('ytv_ai_executor'));try{return await Promise.all(clients.map(async c=>{await c.connect();return(await c.query(query)).rows[0].budget_id;}));}finally{await Promise.all(clients.map(c=>c.end()));}}
// Only this disposable fixture replaces the clock expression. Delivered SQL
// has no argument/session override and always uses PostgreSQL clock_timestamp().
async function at(iso){const fn=sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION'),sql.indexOf('-- The owner'));await owner.query('BEGIN');await owner.query('GRANT ytv_ai_budget_provisioner TO neondb_owner');await owner.query(fn.replace('clock_timestamp()',`TIMESTAMPTZ '${iso}'`));await owner.query('REVOKE ytv_ai_budget_provisioner FROM neondb_owner');await owner.query('COMMIT');}
(async()=>{try{
 await admin.connect();assert.equal((await admin.query('SHOW cluster_name')).rows[0].cluster_name,'codex-claude-007-synthetic-only');assert.equal(path.resolve((await admin.query('SHOW data_directory')).rows[0].data_directory),path.join(fixture,'data'));
 if(!(await admin.query("SELECT FROM pg_roles WHERE rolname='neondb_owner'")).rowCount)await admin.query("CREATE ROLE neondb_owner LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD 'codex-007-local-only'");
 if(!(await admin.query("SELECT FROM pg_database WHERE datname='neondb'")).rowCount)await admin.query('CREATE DATABASE neondb OWNER neondb_owner');await owner.connect();
 await owner.query('DROP SCHEMA IF EXISTS ytv_ai_v1 CASCADE');
 let controlSql=fs.readFileSync(path.resolve(__dirname,'../../contracts/ai/v1/control-operational.sql'),'utf8');
 for(const role of ['ytv_ai_executor','ytv_ai_activator','ytv_ai_reader'])if((await admin.query('SELECT FROM pg_roles WHERE rolname=$1',[role])).rowCount)controlSql=controlSql.replace(new RegExp('CREATE ROLE '+role+'[^;]+;'),'');
 await owner.query(controlSql);
 await owner.query(fs.readFileSync(path.join(root,'work/migration-reporting/operational-budget-2026-10-27/operating-models-budget.sql'),'utf8'));
 await owner.query("ALTER ROLE ytv_ai_executor PASSWORD 'codex-007-local-only'");
 await check('exact migration installs and reruns as non-superuser database owner',async()=>{await owner.query(sql);await owner.query(sql);});
 await check('12 concurrent native-clock executor calls create exactly one row',async()=>{const ids=await concurrent();assert.equal(new Set(ids).size,1);assert.equal((await rows()).length,1);assert.equal((await rows())[0].limit_micros,'30000000');});
 await owner.query("INSERT INTO ytv_ai_v1.budgets VALUES ('ytv-operating-models:2026-11','USD',30000000,1000,2000,false) ON CONFLICT DO NOTHING");
 await owner.query("INSERT INTO ytv_ai_v1.budgets VALUES ('ytv-operating-models:2026-12','USD',30000000,0,0,false) ON CONFLICT DO NOTHING");
 await owner.query("UPDATE ytv_ai_v1.budgets SET reserved_micros=1000,settled_micros=5000 WHERE budget_id='ytv-operating-models:2026-12'");const old=(await rows()).filter(b=>[id('2026-11'),id('2026-12')].includes(b.budget_id));
 await check('Madrid 31/12 23:59:59 -> 01/01 00:00:00: SQL clock, concurrent insert, native_month and history',async()=>{
  for(const [instant,month] of [['2026-12-31T22:59:59Z','2026-12'],['2026-12-31T23:00:00Z','2027-01']]){
   await at(instant);assert.deepEqual([...new Set(await concurrent())],[id(month)]);
   const c=client('ytv_ai_executor');await c.connect();try{const tx={query:async(s,a)=>(await c.query(s.replaceAll('clock_timestamp()',`TIMESTAMPTZ '${instant}'`),a)).rows};const ready=await guard.verifyStorage(tx);assert.equal(ready.nativeMonth,month);assert.equal(ready.budgetId,id(month));assert.equal(await guard.requestMaximum(tx,{runId:'fixture-run',requestId:'fixture-request',taskType:'public.seo-tip',budgetId:id(month),maximumCostMicros:3000000,currency:'USD'}),3000000);}finally{await c.end();}
  }
  assert.deepEqual((await rows()).filter(b=>[id('2026-11'),id('2026-12')].includes(b.budget_id)),old);
  assert.deepEqual((await rows()).find(b=>b.budget_id===id('2027-01')),{budget_id:id('2027-01'),currency:'USD',limit_micros:'30000000',reserved_micros:'0',settled_micros:'0',blocked:false});
 });
 await check('least privilege: no runtime INSERT or role membership; no reader/activator EXECUTE; owner has no login/CREATE/UPDATE/DELETE',async()=>{
  const c=client('ytv_ai_executor');await c.connect();try{await assert.rejects(c.query("INSERT INTO ytv_ai_v1.budgets VALUES ('arbitrary','USD',1,0,0,false)"),{code:'42501'});await assert.rejects(c.query("SELECT ytv_ai_v1.ensure_current_operating_model_budget_v1('2027-02')"),{code:'42883'});}finally{await c.end();}
  for(const role of ['ytv_ai_reader','ytv_ai_activator'])assert.equal((await owner.query("SELECT has_function_privilege($1,'ytv_ai_v1.ensure_current_operating_model_budget_v1()','EXECUTE') AS ok",[role])).rows[0].ok,false);
  const p=(await owner.query("SELECT rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolinherit,rolbypassrls FROM pg_roles WHERE rolname='ytv_ai_budget_provisioner'")).rows[0];assert(Object.values(p).every(v=>v===false));
  // PostgreSQL 16+ retains the creator's implicit ADMIN-only membership, with
  // INHERIT and SET false. No runtime can become or inherit the provisioner.
  const memberships=(await owner.query("SELECT roleid::regrole::text,member::regrole::text,inherit_option,set_option FROM pg_auth_members WHERE roleid='ytv_ai_budget_provisioner'::regrole OR member='ytv_ai_budget_provisioner'::regrole")).rows;
  assert(memberships.every(m=>m.roleid==='ytv_ai_budget_provisioner'&&m.member==='neondb_owner'&&!m.inherit_option&&!m.set_option));
  const acl=(await owner.query("SELECT has_schema_privilege('ytv_ai_budget_provisioner','ytv_ai_v1','CREATE') AS create,has_any_column_privilege('ytv_ai_budget_provisioner','ytv_ai_v1.budgets','UPDATE') AS update,has_table_privilege('ytv_ai_budget_provisioner','ytv_ai_v1.budgets','DELETE') AS delete")).rows[0];assert(Object.values(acl).every(v=>v===false));
 });
 await check('limits, 24 USD alert, old balances and blocked row survive idempotent provisioning',async()=>{
  await owner.query(sql);await assert.rejects(owner.query("UPDATE ytv_ai_v1.budgets SET limit_micros=30000001 WHERE budget_id=$1",[id('2027-01')]),{code:'P0B01'});
  await owner.query('UPDATE ytv_ai_v1.budgets SET settled_micros=24000000,blocked=true WHERE budget_id=$1',[id('2027-01')]);await at('2026-12-31T23:00:00Z');await concurrent();
  const b=(await owner.query('SELECT * FROM ytv_ai_v1.operating_model_budget_status_v1 WHERE budget_id=$1',[id('2027-01')])).rows[0];assert.equal(b.blocked,true);assert.equal(b.settled_micros,'24000000');assert.equal(b.alert_at_24_usd,true);
  assert.deepEqual((await rows()).filter(b=>[id('2026-11'),id('2026-12')].includes(b.budget_id)),old);
  await owner.query(sql); // Leave original clock expression installed locally.
 });
 await check('unchanged native reservation trigger rejects spending above 3 USD/day',async()=>{
  const month=(await owner.query("SELECT to_char(clock_timestamp() AT TIME ZONE 'Europe/Madrid','YYYY-MM') AS month")).rows[0].month;
  await owner.query('BEGIN');try{
   await owner.query("INSERT INTO ytv_ai_v1.revisions(revision,contract_version,payload,actor) VALUES ('daily-limit-fixture','1.0','{}','synthetic')");
   for(const [run,amount] of [['daily-one',3000000],['daily-two',1]]){
    await owner.query("INSERT INTO ytv_ai_v1.runs(run_id,request_id,task_type,request_fingerprint,revision,snapshot,status) VALUES($1,$1,'public.seo-tip','synthetic','daily-limit-fixture','{}','running')",[run]);
    const insert=()=>owner.query("INSERT INTO ytv_ai_v1.reservations VALUES($1,$2,$3,'reserved',NULL)",[run,id(month),amount]);
    if(amount===1)await assert.rejects(insert(),{code:'P0B01'});else await insert();
   }
  }finally{await owner.query('ROLLBACK');}
 });
 }catch(e){results.push({name:'fixture failure',status:'FAIL',error:e.stack});process.exitCode=1;}
 finally{await owner.end();await admin.end();const receipt={scope:'PostgreSQL 17 synthetic 127.0.0.1:55767; exact migration as non-superuser; only rollover tests replace fixture clock expression; no production',results};fs.writeFileSync(path.join(root,'outputs/claude-007-budget-sql-tests.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt,null,2));}
})();
