'use strict';
const {ContractError}=require('../../contracts/ai/v1/core.cjs');
const release=require('./ytubviral-native-release.json');
const policy=require('./web-provider-profiles.json');
const names=Object.freeze({anthropic:'web Claude',openai:'web OpenAI'});
const fail=message=>{throw new ContractError('capability',message);};
// Pure configuration preparation. No credentials, storage or provider transport.
function prepareWebProviderProfiles(configuration,{revision}={}){
 if(!configuration?.profiles?.[configuration.activeProfile]||!Array.isArray(configuration.exceptions))fail('Active configuration required');
 const candidate=structuredClone(configuration),base=candidate.profiles[candidate.activeProfile],preserved=[];
 const claude=structuredClone(base),openai=structuredClone(base),tasks=[];
 for(const [task,definition] of Object.entries(release.taskCatalog)){
  if(definition.executor!=='ai'||definition.runtimeIds.length!==1||definition.runtimeIds[0]!=='web')continue;
  if(!base[task])fail('Complete original web task catalog required');
  const baseline=release.configuration.profiles[release.configuration.activeProfile][task];
  if(baseline.providerId!=='anthropic'){preserved.push({task,reason:'Proveedor de imágenes conservado',selection:base[task]});continue;}
  claude[task]=structuredClone(baseline);
  const untested=definition.capabilities.filter(c=>!policy.testedCapabilities.includes(c));
  if(untested.length||release.policies[task].maxToolCalls!==0){
   // Unsupported capabilities must stay with Claude even if the input is OpenAI.
   openai[task]=structuredClone(baseline);
   preserved.push({task,reason:'Capacidad sin verificar en OpenAI: '+untested.join(', '),selection:openai[task]});
  }else{openai[task]={providerId:policy.openaiProviderId,model:task.startsWith('public.')?policy.publicModel:policy.defaultModel};}
  tasks.push({task,providers:untested.length||release.policies[task].maxToolCalls!==0?['anthropic']:['anthropic',policy.openaiProviderId]});
 }
 candidate.profiles[names.anthropic]=claude;candidate.profiles[names.openai]=openai;
 if(revision)candidate.revision=revision;
 return {configuration:candidate,preserved,tasks,exceptions:structuredClone(candidate.exceptions),rollback:structuredClone(configuration)};
}
function prepareWebProviderChange(configuration,{scope,providerId,reason,revision,actorId}){
 if(!Object.hasOwn(names,providerId)||typeof reason!=='string'||!reason.trim()||!revision||!actorId)fail('Explicit provider change required');
 const plan=prepareWebProviderProfiles(configuration,{revision}),candidate=plan.configuration;
 if(scope==='web')candidate.activeProfile=names[providerId];
 else{
  const task=plan.tasks.find(t=>t.task===scope);if(!task?.providers.includes(providerId))fail('Task/provider capability is not verified');
  candidate.exceptions=candidate.exceptions.filter(e=>!(e.scope==='task'&&e.id===scope));
  candidate.exceptions.push({scope:'task',id:scope,selection:structuredClone(candidate.profiles[names[providerId]][scope]),reason,authorizedBy:actorId});
 }
 return candidate;
}
module.exports={prepareWebProviderProfiles,prepareWebProviderChange};
