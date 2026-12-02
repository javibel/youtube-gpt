'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),crypto=require('node:crypto');
const release=require('../../lib/ai/ytubviral-native-release.json');
const {createObserverChannelService}=require('../../lib/ai/observer-channel-service.cjs');
const {fixture}=require('./web-provider-switch-fixture.cjs');
function noObservations(){
 const pins=Object.fromEntries(Object.entries(release.pins).map(([k,p])=>[k,{peerId:p.peerId,keyId:p.keyId,spkiSha256:p.spkiSha256,publicKey:crypto.createPublicKey({key:Buffer.from(p.spkiDerBase64,'base64'),format:'der',type:'spki'})}]));
 const service=createObserverChannelService({policy:release.observerPolicy,pins,clock:()=>new Date('2026-12-02T12:00:00Z'),database:{role:'executor',controlSchema:'ytv_ai_v1',transactionOriginal(work){return {result:work({query:async()=>[]}),settled:Promise.resolve()};}},retain:fn=>fn(),assertOpen(){},signRequest:()=>assert.fail('No signing'),verifyAgentOriginal:()=>true});
 return c=>service.observe(c,{getActor:async()=> 'admin_'+'a'.repeat(64),signal:new AbortController().signal});
}
for(const scope of ['public.seo-tip','web'])test(scope+' real release/policy round trip without agent observations',async()=>{
 const h=fixture({agentObserve:noObservations()}),original=structuredClone(h.state.current);
 const p=await h.service.previewProvider(h.command(scope,'openai','roundtrip'));
 await h.service.activate(p.previewId);
 const back=await h.service.previewRollback(original.revision,{reason:'Synthetic rollback'});
 await h.service.activate(back.previewId);assert.deepEqual(h.state.current,original);
 assert.equal(h.state.observations.some(c=>c.runtimeId==='agent'),false);
});

test('agent changes and exception provenance still require fresh observations',async()=>{
 for(const change of [c=>{const task=Object.keys(release.taskCatalog).find(t=>release.taskCatalog[t].runtimeIds.includes('agent'));c.profiles[c.activeProfile][task].model=release.modelIds.find(m=>m!==c.profiles[c.activeProfile][task].model);},c=>{const task=Object.keys(release.taskCatalog).find(t=>release.taskCatalog[t].runtimeIds.includes('agent'));c.exceptions.push({scope:'task',id:task,selection:c.profiles[c.activeProfile][task],reason:'Different provenance',authorizedBy:'synthetic-admin'});}]){
  const h=fixture({agentObserve:noObservations()}),c=structuredClone(h.state.current);c.revision='agent-change';change(c);
  await assert.rejects(h.service.preview(c,{reason:'Agent change'}));assert.equal(h.state.events.length,0);
 }
});
test('activation recomputes exemption and keeps web readiness mandatory',async()=>{
 const h=fixture({agentObserve:noObservations()});
 const p=await h.service.previewProvider(h.command('web','openai','recheck'));
 h.state.openaiKey=false;await assert.rejects(h.service.activate(p.previewId),{code:'credentials'});assert.equal(h.state.events.length,0);
 h.state.openaiKey=true;h.state.current.revision='concurrent';await assert.rejects(h.service.activate(p.previewId),{code:'configuration'});assert.equal(h.state.events.length,0);
});

test('another instance rejects missing preview before all writes and allows review again',async()=>{
 const a=fixture(),b=fixture(),p=await a.service.previewProvider(a.command('public.seo-tip','openai','instance-a'));
 await assert.rejects(b.service.activate(p.previewId),{code:'preview_lost'});assert.equal(b.state.events.length,0);assert.equal(b.state.revisions.size,1);
 const fresh=await b.service.previewProvider(b.command('public.seo-tip','openai','instance-b'));await b.service.activate(fresh.previewId);assert.equal(b.state.events.length,1);
});
