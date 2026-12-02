'use strict';
const assert=require('node:assert/strict');
const {createRegistry}=require('../../contracts/ai/v1/core.cjs');
const {createConfigurationService}=require('../../lib/ai/configuration-service.cjs');
const release=require('../../lib/ai/ytubviral-native-release.json');
function fixture({clock=()=>1000,agentObserve}={}){
 const state={current:structuredClone(release.configuration),openaiKey:true,modelAvailable:true,agentReady:true,events:[],observations:[],revisions:new Map()};
 state.revisions.set(state.current.revision,structuredClone(state.current));
 const registry=createRegistry();
 for(const [providerId,models,adapterVersion] of [['anthropic',release.models,'messages-v1'],['openai',release.openaiModels,'responses-v1'],['ideogram',{'ideogram-v3':{verified:true,executors:['ai'],capabilities:['image_generation','json','text']}},'brand-image-v1']]){
  registry.register({providerId,models,adapterVersion,credentialRef:providerId==='anthropic'?release.observerPolicy.credentialRef:'test:'+providerId,enabled:true,execute:async()=>assert.fail('Administrative switch cannot generate')});
 }
 const reader={active:async()=>structuredClone(state.current),revision:async id=>structuredClone(state.revisions.get(id)??null),previousRevision:async revision=>state.events.findLast(e=>e.revision===revision)?.previousRevision??null,
  operatingBudgetStatus:async()=>({budgetId:'ytv-operating-models:2026-12',currency:'USD',limitMicros:30000000,settledMicros:1230000,reservedMicros:120000,blocked:false})};
 const service=createConfigurationService({registry,reader,activator:{publish:async c=>state.revisions.set(c.revision,structuredClone(c)),activate:async(revision,c)=>{assert.equal(c.expectedRevision,state.current.revision);state.events.push({revision,previousRevision:state.current.revision});state.current=structuredClone(state.revisions.get(revision));return {revision};}},
  taskCatalog:release.taskCatalog,getActor:async()=> 'synthetic-admin',getRuntimes:async()=>release.runtimes,isTaskFunded:task=>release.policies[task]?.budget.maxCostMicros!==0,
  checkCredential:async c=>{state.observations.push(c);if(c.runtimeId==='agent'&&agentObserve)return agentObserve(c);return (c.providerId!=='openai'||state.openaiKey)&&(c.runtimeId!=='agent'||state.agentReady);},
  checkModelAvailability:async c=>{state.observations.push(c);if(c.runtimeId==='agent'&&agentObserve)return agentObserve(c);return {runtimeId:c.runtimeId,providerId:c.providerId,credentialRef:c.credentialRef,requestedModel:c.model,resolvedModel:c.providerId==='openai'&&!state.modelAvailable?'incompatible':c.model,exactModelMatch:!(c.providerId==='openai'&&!state.modelAvailable),metadataAccessible:!(c.providerId==='openai'&&!state.modelAvailable),selectionUnchanged:true,generationVerified:false,budgetVerified:false};},clock});
 return {state,service,registry,reader,release,command:(scope,providerId,revision)=>({scope,providerId,revision,expectedRevision:state.current.revision,reason:'Synthetic review'})};
}
module.exports={fixture};

