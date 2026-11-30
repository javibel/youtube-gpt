'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {harness}=require('./shared-runtime.test.cjs');
// Wiring only. Native SQL, locks and counters are exercised by the PG suite.
function rig(){
 const h=harness(),events=[];let failSweep=false;
 const file=path.resolve(__dirname,'../../lib/ai/shared-runtime-bootstrap.cjs'),real=createRequire(file),entry={exports:{}};
 const guard={policy:{budgetId:'synthetic-budget'},validateAdmission:()=>true,verifyAssignments:()=>{},verifyStorage:async()=>{events.push('verify');assert.equal(h.state.budgets[0].reserved_micros,'0');return {};},requestMaximum:async()=>{events.push('headroom');assert.equal(events.at(-2),'sweep');return 10;}};
 const stores=real('../../contracts/ai/v1/control-store.cjs');
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:entry,structuredClone,AbortSignal,AbortController,setTimeout,clearTimeout,require:id=>{
  if(id==='../../contracts/ai/v1/operating-budget.cjs')return {captureOperatingBudget:()=>guard};
  if(id==='../../contracts/ai/v1/control-store.cjs')return {...stores,createControlStore:(db,registry,options)=>{
   assert.equal(options.requireDispatchClaim,true);
   return {...stores.createControlStore(db,registry,options),releaseExpiredUndispatched:async({budgetId})=>{assert.equal(budgetId,'synthetic-budget');events.push('sweep');if(failSweep)throw Error('Synthetic sweep failed');h.state.budgets[0].reserved_micros='0';return {released:1,releasedMicros:100};}};
  }};
  return real(id);
 }},{filename:file});
 h.options.operatingBudget={};h.state.budgets[0].reserved_micros='100';
 h.options.readerDatabase={...h.options.readerDatabase,transactionOriginal:fn=>({result:Promise.resolve().then(()=>fn({})),settled:Promise.resolve()})};
 return {h,events,bootstrap:entry.exports.createSharedRuntimeBootstrap(h.options),fail:()=>{failSweep=true;}};
}
test('operating readiness sweeps a full pool before headroom verification; authorized requests sweep before narrowing',async()=>{
 const r=rig(),prepared=await r.bootstrap.prepare();assert.deepEqual(r.events,['sweep','verify']);
 await prepared.factory({userId:'owner',taskType:'summary',language:'es',instructionsVersion:'fixture-v1'});
 assert.deepEqual(r.events,['sweep','verify','sweep','headroom']);assert.equal(r.h.state.dispatches.length,0);
});
test('unauthorized budget cannot trigger cleanup',async()=>{
 const r=rig(),prepared=await r.bootstrap.prepare();r.h.state.grant={budgetId:'foreign'};
 await assert.rejects(prepared.factory({userId:'owner',taskType:'summary',language:'es',instructionsVersion:'fixture-v1'}),{code:'permissions'});assert.deepEqual(r.events,['sweep','verify']);
});
test('failed cleanup denies admission without a provider retry',async()=>{
 const r=rig(),prepared=await r.bootstrap.prepare();r.fail();
 await assert.rejects(prepared.factory({userId:'owner',taskType:'summary',language:'es',instructionsVersion:'fixture-v1'}));assert.deepEqual(r.events,['sweep','verify','sweep']);assert.equal(r.h.state.dispatches.length,0);
});


test('operating readiness permits positive headroom below the old request ceiling; admission quotes decide fit',async()=>{
 const r=rig();r.h.state.budgets[0].limit_micros='1';await r.bootstrap.prepare();assert.deepEqual(r.events,['sweep','verify']);
});
