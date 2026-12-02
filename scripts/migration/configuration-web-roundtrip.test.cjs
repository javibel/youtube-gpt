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
