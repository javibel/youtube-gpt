'use strict';
const {randomUUID}=require('node:crypto');const {ContractError}=require('../../contracts/ai/v1/core.cjs');
const {checkModelMetadata}=require('./model-metadata-readiness.cjs');
const {prepareWebProviderProfiles,prepareWebProviderChange}=require('./web-provider-profiles.cjs');
const fail=(code,message)=>{throw new ContractError(code,message);};
const atStage=async(stage,work)=>{try{return await work();}catch(error){const safe=new ContractError(error instanceof ContractError?error.code:'uncertain','Configuration validation failed');safe.stage=stage;throw safe;}};
const stable=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(stable).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stable(value[key])).join(',')+'}';
// Trusted read-only validator. Scope is captured by server construction, never
// from a configuration or an HTTP command. It owns no actor/store/activation.
function createConfigurationValidator({registry,taskCatalog,getRuntimes,checkCredential,checkModelAvailability,isTaskFunded}={},scope){
 if(isTaskFunded!==undefined&&typeof isTaskFunded!=='function')fail('configuration','Original task funding capability required');
 if(typeof registry?.resolve!=='function'||typeof getRuntimes!=='function'||typeof checkCredential!=='function'||typeof checkModelAvailability!=='function'||!taskCatalog||typeof taskCatalog!=='object')fail('configuration','Original configuration validation capabilities required');
 registry=Object.freeze({resolve:registry.resolve.bind(registry)});
 const catalog=structuredClone(taskCatalog);
 for(const item of Object.values(catalog))if(!item||!['ai','coding'].includes(item.executor)||!Array.isArray(item.capabilities)||item.capabilities.some(v=>typeof v!=='string'||!v)||!Array.isArray(item.runtimeIds)||!item.runtimeIds.length||item.runtimeIds.some(v=>typeof v!=='string'||!v)||item.agentIds!==undefined&&(!Array.isArray(item.agentIds)||item.agentIds.some(v=>typeof v!=='string'||!v)))fail('configuration','Explicit task capabilities and runtimes required');
 if(!Object.keys(catalog).length)fail('configuration','Task catalog cannot be empty');
 let observationRuntimeId,staticOnly=false;
 if(scope!==undefined){
  if(!scope||typeof scope!=='object'||Array.isArray(scope)||require('node:util').types.isProxy(scope))fail('configuration','Original observation scope required');
  const d=Object.getOwnPropertyDescriptors(scope);
  if(Reflect.ownKeys(d).some(k=>!['runtimeId','staticOnly'].includes(k))||!d.runtimeId||!Object.hasOwn(d.runtimeId,'value')||typeof d.runtimeId.value!=='string'||!d.runtimeId.value.trim()||!Object.values(catalog).some(item=>item.runtimeIds.includes(d.runtimeId.value))||d.staticOnly&&(!Object.hasOwn(d.staticOnly,'value')||d.staticOnly.value!==true||d.runtimeId.value!=='web'))fail('configuration','Observation runtime is outside the catalog');
  observationRuntimeId=d.runtimeId.value;
  staticOnly=d.staticOnly?.value===true;
 }
 async function validate(config,previous){
  try{config=structuredClone(config);}catch{fail('configuration','Configuration data cannot be captured');}
  const runtimes=await getRuntimes();if(!Array.isArray(runtimes)||runtimes.some(r=>!r||typeof r.id!=='string'||!Array.isArray(r.contractVersions)||!r.adapters||typeof r.adapters!=='object'||Array.isArray(r.adapters))||new Set(runtimes.map(r=>r.id)).size!==runtimes.length)fail('configuration','Runtime declarations unavailable or ambiguous');
  if(!config?.profiles||typeof config.profiles!=='object'||!Array.isArray(config.exceptions))fail('configuration','Explicit profiles and exceptions required');
  for(const ex of config.exceptions){if(!ex||!['task','agent'].includes(ex.scope))fail('configuration','Invalid exception');if(ex.scope==='task'&&!Object.hasOwn(catalog,ex.id)||ex.scope==='agent'&&!Object.values(catalog).some(t=>t.agentIds?.includes(ex.id)))fail('configuration','Exception references an unknown task or agent');}
  const candidates=[];
  for(const [profile,tasks] of Object.entries(config.profiles)){
   if(!tasks||stable(Object.keys(tasks).sort())!==stable(Object.keys(catalog).sort()))fail('configuration','Every profile must cover the complete task catalog');
   for(const [taskType,definition] of Object.entries(catalog)){
    const base={...config,activeProfile:profile};
    // Validate the base assignment even when an exception masks it.
    registry.resolve({...base,exceptions:[]},{taskType,requiredCapabilities:definition.capabilities},{executor:definition.executor});
    for(const agentId of [undefined,...definition.agentIds??[]]){
     const snapshot=registry.resolve(base,{taskType,requiredCapabilities:definition.capabilities},{agentId,executor:definition.executor});
     for(const id of definition.runtimeIds){const runtime=runtimes.find(r=>r.id===id);if(!runtime?.contractVersions?.includes(config.contractVersion)||runtime.adapters?.[snapshot.providerId]!==snapshot.adapterVersion)fail('capability','Runtime does not support the selected configuration');}
     candidates.push({profile,taskType,agentId,snapshot,definition});
    }
   }
  }
  // This also validates activeProfile and the full structural contract.
  const taskType=Object.keys(catalog)[0];registry.resolve(config,{taskType,requiredCapabilities:catalog[taskType].capabilities},{executor:catalog[taskType].executor});
  // Static compatibility for every runtime is complete before any account read.
  // Only service-owned active data can establish this exemption. Include the
  // default assignment and every agent identity, even unfunded tasks. Compare
  // full applicable exception provenance, not revision/profile names.
  const assignment=(c,taskType,definition,agentId)=>{
   const snapshot=registry.resolve(c,{taskType,requiredCapabilities:definition.capabilities},{agentId,executor:definition.executor});
   const exception=c.exceptions.find(e=>e.scope==='task'&&e.id===taskType)??c.exceptions.find(e=>e.scope==='agent'&&e.id===agentId)??null;
   return stable({providerId:snapshot.providerId,model:snapshot.model,credentialRef:snapshot.credentialRef,adapterVersion:snapshot.adapterVersion,exception});
  };
  const agentUnchanged=!!previous&&Object.entries(catalog).filter(([,d])=>d.runtimeIds.includes('agent')).every(([task,d])=>[undefined,...d.agentIds??[]].every(agent=>assignment(config,task,d,agent)===assignment(previous,task,d,agent)));
  const resolved=[],checkedModels=new Map();
  for(const {profile,taskType,agentId,snapshot,definition}of candidates){
   const funded=isTaskFunded===undefined?true:isTaskFunded(taskType);if(typeof funded!=='boolean')fail('configuration','Original task funding decision required');
   const modelMetadata=[];
   for(const id of definition.runtimeIds){
    if(staticOnly||!funded||id==='agent'&&agentUnchanged||id==='web'&&profile!==config.activeProfile)continue;
    if(observationRuntimeId!==undefined&&id!==observationRuntimeId)continue;
    if(definition.executor==='ai'){const binding={runtimeId:id,credentialRef:snapshot.credentialRef,providerId:snapshot.providerId,model:snapshot.model},key=stable(binding);if(!checkedModels.has(key))checkedModels.set(key,await atStage(id==='agent'?'agent':'web-model',()=>checkModelMetadata(checkModelAvailability,binding)));modelMetadata.push(checkedModels.get(key));}
    await atStage(id==='agent'?'agent':'web-credential',async()=>{if(await checkCredential({runtimeId:id,credentialRef:snapshot.credentialRef,providerId:snapshot.providerId})!==true)fail('credentials','Required runtime credential is unavailable');});
   }
   resolved.push({profile,taskType,agentId:agentId??null,providerId:snapshot.providerId,model:snapshot.model,adapterVersion:snapshot.adapterVersion,exception:snapshot.exception,modelMetadata,...(!funded?{funding:'unfunded',executionAvailable:false,observedRuntimeIds:[],unobservedRuntimeIds:[...definition.runtimeIds]}:observationRuntimeId===undefined?{}:{observedRuntimeIds:definition.runtimeIds.filter(id=>!staticOnly&&id===observationRuntimeId),unobservedRuntimeIds:definition.runtimeIds.filter(id=>staticOnly||id!==observationRuntimeId)})});
  }
  return resolved;
 }
 return validate;
}
function createConfigurationService({registry,reader,activator,taskCatalog,getActor,getRuntimes,checkCredential,checkModelAvailability,isTaskFunded,clock=Date.now,previewTtlMs=300000}={}){
 if(typeof registry?.resolve!=='function'||typeof reader?.active!=='function'||typeof reader?.revision!=='function'||typeof activator?.publish!=='function'||typeof activator?.activate!=='function'||typeof getActor!=='function'||typeof getRuntimes!=='function'||typeof checkCredential!=='function'||typeof checkModelAvailability!=='function'||typeof clock!=='function'||!taskCatalog||typeof taskCatalog!=='object'||!Number.isSafeInteger(previewTtlMs)||previewTtlMs<1||previewTtlMs>300000)fail('configuration','Trusted operator control dependencies and model metadata required');
 const previews=new Map(),validate=createConfigurationValidator({registry,taskCatalog,getRuntimes,checkCredential,checkModelAvailability,isTaskFunded});
 async function actor(action){const id=await getActor(action);if(typeof id!=='string'||!id.trim())fail('permissions','Operator permission required');return id;}
 async function prepare(config,{reason,existing=false}={}){
  const actorId=await actor('preview');if(typeof reason!=='string'||!reason.trim())fail('invalid_format','A change reason is required');
  const previous=await reader.active(),candidate=structuredClone(config);if(!existing&&Array.isArray(candidate?.exceptions))candidate.exceptions=candidate.exceptions.map(ex=>previous?.exceptions.some(old=>stable(old)===stable(ex))?ex:({...ex,authorizedBy:actorId}));
  const assignments=await validate(candidate,previous);
  const stored=await reader.revision(candidate.revision);if(stored&&stable(stored)!==stable(candidate))fail('configuration','Revision identity already contains different configuration');if(existing&&!stored)fail('configuration','Rollback revision is unavailable');
  for(const [id,preview]of previews)if(preview.expiresAt<=clock())previews.delete(id);
  const previewId=randomUUID(),expiresAt=clock()+previewTtlMs;
  previews.set(previewId,{actorId,candidate,expectedRevision:previous?.revision??null,reason,expiresAt});
  return {previewId,expiresAt,previousRevision:previous?.revision??null,revision:candidate.revision,activeProfile:candidate.activeProfile,assignments,exceptions:structuredClone(candidate.exceptions)};
 }
 return Object.freeze({
  async current(){await actor('read');return structuredClone(await reader.active());},
  async panelState(){
   await actor('read');const configuration=structuredClone(await reader.active());
   const plan=configuration?prepareWebProviderProfiles(configuration):null;
   let operatingBudget=null;try{operatingBudget=await reader.operatingBudgetStatus?.()??null;}catch{/* Unavailable is not zero spend. Switching remains reviewable. */}
   return {configuration,providerOptions:plan?{tasks:plan.tasks,preserved:plan.preserved}:null,
    previousRevision:configuration?await reader.previousRevision?.(configuration.revision)??null:null,operatingBudget};
  },
  async previewProvider({scope,providerId,reason,revision,expectedRevision}){
   const actorId=await actor('preview'),current=await reader.active();
   if(!current||current.revision!==expectedRevision)fail('configuration','Active configuration changed; refresh');
   const candidate=prepareWebProviderChange(current,{scope,providerId,reason,revision,actorId});
   const result=await prepare(candidate,{reason});
   if(result.previousRevision!==expectedRevision){previews.delete(result.previewId);fail('configuration','Active configuration changed; preview again');}
   return result;
  },
  async validate(config){await actor('validate');return {valid:true,assignments:await validate(structuredClone(config),await reader.active())};},
  preview:prepare,
  async previewRollback(revision,{reason}={}){await actor('preview');const config=await reader.revision(revision);if(!config)fail('configuration','Rollback revision is unavailable');return prepare(config,{reason,existing:true});},
  async activate(previewId){
   const actorId=await actor('activate'),preview=previews.get(previewId);if(!preview)fail('preview_lost','Preview unavailable on this instance; preview again');if(preview.actorId!==actorId||preview.expiresAt<=clock())fail('permissions','Fresh preview for this operator required');
   await validate(preview.candidate,await reader.active());if(preview.expiresAt<=clock())fail('permissions','Preview expired during validation');const current=await reader.active();
   if(current?.revision===preview.candidate.revision){previews.delete(previewId);return {revision:current.revision,alreadyActive:true};}
   if((current?.revision??null)!==preview.expectedRevision)fail('configuration','Active configuration changed; preview again');
   const stored=await reader.revision(preview.candidate.revision);if(stored&&stable(stored)!==stable(preview.candidate))fail('configuration','Candidate revision changed');
   if(!stored)await activator.publish(preview.candidate,{actor:actorId});
   const result=await activator.activate(preview.candidate.revision,{expectedRevision:preview.expectedRevision,actor:actorId,reason:preview.reason});previews.delete(previewId);return result;
  },
 });
}
module.exports={createConfigurationService,createConfigurationValidator};
