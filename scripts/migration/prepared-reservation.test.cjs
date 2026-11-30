'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createRegistry}=require('../../contracts/ai/v1/core.cjs');
function fixture(change={}){
 const registry=createRegistry();let calls=0;
 registry.register({providerId:'synthetic',adapterVersion:'v1',credentialRef:'test:only',enabled:true,models:{model:{verified:true,executors:['ai'],capabilities:['text']}},execute:()=>assert.fail('Prepared execution required'),prepare:async()=>({reservationMicros:10,currency:'USD',interruptionUsage:{costMicros:10,currency:'USD',priceVersion:'synthetic-bound',estimated:true},execute:async()=>{calls++;return{status:'completed',text:'Synthetic',usage:{costMicros:3,currency:'USD',priceVersion:'synthetic',estimated:false}};},...change})});
 const config={contractVersion:'1.0',revision:'synthetic',fallback:'none',activeProfile:'default',profiles:{default:{summary:{providerId:'synthetic',model:'model'}}},exceptions:[]};
 const request={requestId:'synthetic',taskType:'summary',contractVersion:'1.0',inputVersion:'1',language:'es',instructions:'Synthetic',instructionsVersion:'1',messages:[{role:'user',content:[{type:'text',text:'Synthetic'}]}],requiredCapabilities:['text'],toolPolicy:{allowed:[],maxCalls:0},budget:{currency:'USD',maxCostMicros:3000000,maxOutputTokens:10,deadlineMs:1000}};
 const snapshot=registry.resolve(config,request);return{registry,request,snapshot,calls:()=>calls};
}
test('preparation binds input, snapshot, identity and deadline, and can execute only once',async()=>{
 const f=fixture(),prepared=await f.registry.preparePinned(f.snapshot,f.request,{runId:'run'});assert.equal(prepared.reservationMicros,10);assert(Object.isFrozen(prepared));
 for(const [snapshot,request,runId]of [[{...f.snapshot,configRevision:'changed'},f.request,'run'],[f.snapshot,{...f.request,instructions:'changed'},'run'],[f.snapshot,f.request,'other'],[f.snapshot,{...f.request,budget:{...f.request.budget,deadlineMs:1001}},'run']])await assert.rejects(f.registry.runPinned(snapshot,request,{runId,prepared}),{code:'permissions'});
 assert.equal(f.calls(),0);assert.equal((await f.registry.runPinned(f.snapshot,{...f.request,budget:{...f.request.budget,deadlineMs:500}},{runId:'run',prepared})).usage.costMicros,3);
 await assert.rejects(f.registry.runPinned(f.snapshot,f.request,{runId:'run',prepared}),{code:'permissions'});assert.equal(f.calls(),1);
});
test('malformed, over-ceiling or foreign-currency quotes cannot authorize a prepared execution',async()=>{
 for(const change of [{reservationMicros:3000001},{reservationMicros:-1},{currency:'EUR'},{interruptionUsage:{costMicros:3000000,currency:'USD',priceVersion:'fake',estimated:true}}]){const f=fixture(change);await assert.rejects(f.registry.preparePinned(f.snapshot,f.request,{runId:'run'}),{code:'configuration'});assert.equal(f.calls(),0);}
});
test('pre-cancelled prepared execution remains exact zero and never calls the adapter',async()=>{
 const f=fixture(),prepared=await f.registry.preparePinned(f.snapshot,f.request,{runId:'run'}),controller=new AbortController();controller.abort();const out=await f.registry.runPinned(f.snapshot,f.request,{runId:'run',prepared,signal:controller.signal});assert.equal(out.usage.costMicros,0);assert.equal(out.usage.priceVersion,'not-dispatched-v1');assert.equal(f.calls(),0);
});
