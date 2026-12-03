'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContractError}=require('../../contracts/ai/v1/core.cjs');
const {fixture,release}=require('./provider-isolation-fixture.cjs');
for(const [provider,failure]of [['openai','model'],['openai','credential'],['openai','hang'],['anthropic','model']]){
 test(provider+' '+failure+': real active release installs tasks and panel, denies only unavailable provider before reservation',async()=>{
  const h=fixture({provider,failure});await h.start();
  assert.equal((await h.service().current()).revision,h.state.head.revision);
  const bad=provider==='openai'?'public.seo-tip':'public.thumbnail-review',good=provider==='openai'?'public.thumbnail-review':'public.seo-tip';
  const observations=h.state.observations.length;
  for(let i=0;i<2;i++)await assert.rejects(h.invoke(bad),e=>e instanceof ContractError&&e.code==='provider_unavailable');
  assert.equal(h.state.reserveCalls,0);assert.equal(h.state.preflights,0);assert.equal(h.state.dispatches.length,0);assert.equal(h.state.observations.length,observations);
  const result=await h.invoke(good);assert.equal(result.accounting.state,'settled');assert.equal(h.state.reserveCalls,1);assert.deepEqual(h.state.dispatches,[provider==='openai'?'anthropic':'openai']);
  if(failure==='hang')assert.equal(h.state.hungSignal.aborted,true);
 });
}
test('effective exceptions, not the base profile, determine isolated admission',async()=>{
 const h=fixture();
 h.state.head.exceptions.push({scope:'task',id:'public.thumbnail-review',selection:{providerId:'openai',model:'gpt-6-luna'},reason:'Synthetic exception',authorizedBy:'synthetic-admin'});
 h.state.revisions.set(h.state.head.revision,structuredClone(h.state.head));
 await h.start();await assert.rejects(h.invoke('public.thumbnail-review'),{code:'provider_unavailable'});
 assert.equal(h.state.reserveCalls,0);assert.equal(h.state.dispatches.length,0);
});
test('recovery and late completion cannot reopen a provider until the next startup',async()=>{
 const h=fixture({failure:'hang'});await h.start();const count=h.state.observations.length;
 h.state.failure=null;h.state.resolveHang(true);await new Promise(resolve=>setImmediate(resolve));
 await assert.rejects(h.invoke('public.seo-tip'),{code:'provider_unavailable'});assert.equal(h.state.observations.length,count);
 const fresh=fixture({failure:null});await fresh.start();assert.equal((await fresh.invoke('public.seo-tip')).accounting.state,'settled');
});
test('inactive models never probe; active Claude starts with and without OpenAI readiness',async()=>{
 for(const failure of ['model','credential','hang',null]){
  const h=fixture({failure,switched:false});
  h.state.head.profiles.Dormant={...structuredClone(h.state.head.profiles[h.state.head.activeProfile]),'public.seo-tip':{providerId:'openai',model:'gpt-6-luna'}};
  h.state.revisions.set(h.state.head.revision,structuredClone(h.state.head));
  await h.start();assert(h.state.observations.every(c=>c.providerId==='anthropic'));
  assert.equal((await h.invoke('public.seo-tip')).execution.providerId,'anthropic');
 }
});
test('bad configuration, immutable revision, catalog, pool or database remain fatal despite provider outage',async()=>{
 for(const mutate of [
  h=>delete h.state.head.profiles[h.state.head.activeProfile]['public.seo-tip'],
  h=>h.state.head.profiles[h.state.head.activeProfile]['public.seo-tip'].model='unknown',
  h=>h.state.head.exceptions.push({scope:'task',id:'unknown',selection:{providerId:'openai',model:'gpt-6-luna'},reason:'Synthetic',authorizedBy:'synthetic-admin'}),
  h=>h.state.revisions.delete(h.state.head.revision),
  h=>h.options.getRuntimes=async()=>[],
  h=>h.state.budget.blocked=true,
  h=>h.state.databaseFailure=true,
 ]){
  const h=fixture({failure:'hang'});mutate(h);await assert.rejects(h.start());assert.equal(h.service(),undefined);assert.equal(h.state.reserveCalls,0);assert.equal(h.state.dispatches.length,0);
 }
});
test('caller cancellation still prevents both installations',async()=>{
 const {createSharedRuntimeBootstrap}=require('../../lib/ai/shared-runtime-bootstrap.cjs');
 const h=fixture({failure:'hang'}),controller=new AbortController();
 const pending=createSharedRuntimeBootstrap(h.options).prepare({signal:controller.signal});
 while(!h.state.hungSignal)await new Promise(resolve=>setImmediate(resolve));
 controller.abort();await assert.rejects(pending,{code:'cancelled'});assert.equal(h.service(),undefined);
});
test('cooperative provider cancellation at its deadline stays unavailable and cannot start credential reads',async()=>{
 const {observeProvider}=require('../../lib/ai/provider-startup-readiness.cjs');
 let credentials=0;
 const result=await observeProvider({credential:{runtimeId:'web',providerId:'openai',credentialRef:'synthetic'},models:['synthetic-model'],timeoutMs:10,signal:new AbortController().signal,
  checkCredential:async()=>{credentials++;return true;},checkModelAvailability:c=>new Promise(resolve=>c.signal.addEventListener('abort',()=>resolve({runtimeId:c.runtimeId,providerId:c.providerId,credentialRef:c.credentialRef,requestedModel:c.model,resolvedModel:c.model,exactModelMatch:true,metadataAccessible:true,selectionUnchanged:true,generationVerified:false,budgetVerified:false}),{once:true}))});
 assert.equal(result.status,'unavailable');assert.equal(result.code,'deadline');assert.equal(credentials,0);
});
