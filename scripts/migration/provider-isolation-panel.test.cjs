'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,release}=require('./provider-isolation-fixture.cjs');
const {load}=require('./route-harness.cjs');
function routeFor(h){
 const route=load('app/api/admin/ai-configuration/route.ts',{
  '@/lib/auth-guards':{requireAdmin:async()=>({ok:true,email:'synthetic@example.invalid'})},
  '@/lib/ai/configuration-runtime':{getConfigurationService:h.service},
  '@/lib/ai/operational-readiness':{waitForOperationalWebRuntime:h.start},
 },{TextDecoder,performance,setTimeout,clearTimeout,console:{error(){}}});
 return{read:()=>route.GET(new Request('https://synthetic.invalid/api/admin/ai-configuration')),post:async command=>{
  const response=await route.POST(new Request('https://synthetic.invalid/api/admin/ai-configuration',{method:'POST',headers:{origin:'https://synthetic.invalid','content-type':'application/json'},body:JSON.stringify(command)}));
  return{status:response.status,body:await response.json()};
 }};
}
for(const failure of ['model','credential','hang'])test('HTTP roundtrip; OpenAI '+failure+' on rollback retains destination checks',async()=>{
 const h=fixture({switched:false,failure:null}),route=routeFor(h);await h.start();
 const out=await route.post({action:'provider',scope:'public.seo-tip',providerId:'openai',revision:'synthetic-switch',expectedRevision:release.configuration.revision,reason:'Synthetic switch'});assert.equal(out.status,200);
 assert.equal((await route.post({action:'activate',previewId:out.body.previewId})).status,200);
 assert.equal((await h.invoke('public.seo-tip')).execution.providerId,'openai');
 h.state.failure=failure;const from=h.state.observations.length;
 assert.equal((await route.read()).status,200);
 assert.equal((await route.post({action:'validate',configuration:release.configuration})).status,200);
 const back=await route.post({action:'rollback',revision:release.configuration.revision,reason:'Synthetic rollback'});assert.equal(back.status,200);
 assert.equal((await route.post({action:'activate',previewId:back.body.previewId})).status,200);
 assert(h.state.observations.slice(from).every(c=>c.providerId==='anthropic'));
 assert(h.state.observations.slice(from).some(c=>c.stage==='credential'));
 assert(h.state.observations.slice(from).some(c=>c.stage==='model'));
 assert.equal((await h.invoke('public.seo-tip')).execution.providerId,'anthropic');assert.equal(h.state.head.revision,release.configuration.revision);
});
test('cold mixed startup with OpenAI down exposes GET/validate/rollback/activate and admits Claude afterward',async()=>{
 const h=fixture(),route=routeFor(h);assert.equal((await route.read()).status,200);
 await assert.rejects(h.invoke('public.seo-tip'),{code:'provider_unavailable'});
 assert.equal((await route.post({action:'validate',configuration:release.configuration})).status,200);
 const back=await route.post({action:'rollback',revision:release.configuration.revision,reason:'Synthetic rollback'});assert.equal(back.status,200);
 assert.equal((await route.post({action:'activate',previewId:back.body.previewId})).status,200);
 assert.equal((await h.invoke('public.seo-tip')).execution.providerId,'anthropic');
});
for(const failure of ['model','credential'])test('rollback destination '+failure+' is rechecked at activation',async()=>{
 const h=fixture(),route=routeFor(h);await h.start();
 const back=await route.post({action:'rollback',revision:release.configuration.revision,reason:'Synthetic rollback'});assert.equal(back.status,200);
 h.state.provider='anthropic';h.state.failure=failure;
 assert.equal((await route.post({action:'activate',previewId:back.body.previewId})).status,failure==='credential'?503:409);assert.equal(h.state.events.length,0);
 assert.equal((await route.post({action:'validate',configuration:release.configuration})).status,failure==='credential'?503:409);
});
