'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContractError}=require('../../contracts/ai/v1/core.cjs');
const {fixture}=require('./provider-isolation-fixture.cjs');
for(const [provider,failure]of [['openai','model'],['openai','credential'],['openai','hang'],['anthropic','model']]){
 test(provider+' '+failure+': real active release installs tasks and panel, denies only unavailable provider before reservation',async()=>{
  const h=fixture({provider,failure});await h.start();
  assert.equal((await h.service().current()).revision,h.state.head.revision);
  const bad=provider==='openai'?'public.seo-tip':'public.thumbnail-review',good=provider==='openai'?'public.thumbnail-review':'public.seo-tip';
  const observations=h.state.observations.length;
  for(let i=0;i<2;i++)await assert.rejects(h.invoke(bad),e=>e instanceof ContractError&&e.code==='provider_unavailable');
  assert.equal(h.state.reserveCalls,0);assert.equal(h.state.dispatches.length,0);assert.equal(h.state.observations.length,observations);
  const result=await h.invoke(good);assert.equal(result.accounting.state,'settled');assert.equal(h.state.reserveCalls,1);assert.deepEqual(h.state.dispatches,[provider==='openai'?'anthropic':'openai']);
  if(failure==='hang')assert.equal(h.state.hungSignal.aborted,true);
 });
}
