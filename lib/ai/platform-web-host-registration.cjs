'use strict';
// Native Node preloading API. Import and registration are inert: no environment,
// module path, TypeScript loader, secret, pool, provider or deployment is used.
const key=Symbol.for('ytubviral.ai.platform-web-host-factory.v1');
const consumed=Symbol.for('ytubviral.ai.platform-web-host-factory-consumed.v1');
const {types}=require('node:util');
const {NATIVE_PROVIDER_SCHEMAS}=require('./adapters/native-provider-owner.cjs');
const nativeConfigurations=new WeakMap();
const failure=()=>new Error('Original native platform web host registration required');
function registerOriginalPlatformWebHostFactory(factory,options){
 if(globalThis[consumed])throw new Error('Native platform web host preparation already began');
 if(typeof factory!=='function'||!options||typeof options!=='object'||Array.isArray(options))throw failure();
 const descriptors=Object.getOwnPropertyDescriptors(options),names=Reflect.ownKeys(descriptors);
 if(names.some(name=>!['signal','prepareTimeoutMs','stopTimeoutMs'].includes(name))
  ||!Object.hasOwn(descriptors,'prepareTimeoutMs')||!Object.hasOwn(descriptors,'stopTimeoutMs')
  ||names.some(name=>!Object.hasOwn(descriptors[name],'value')))throw failure();
 const signal=descriptors.signal?.value,prepareTimeoutMs=descriptors.prepareTimeoutMs.value,stopTimeoutMs=descriptors.stopTimeoutMs.value;
 if(!Number.isSafeInteger(prepareTimeoutMs)||prepareTimeoutMs<1||prepareTimeoutMs>300000
  ||!Number.isSafeInteger(stopTimeoutMs)||stopTimeoutMs<1||stopTimeoutMs>30000
  ||signal!==undefined&&(!(signal instanceof AbortSignal)||signal.aborted))throw failure();
 const previous=globalThis[key];
 if(previous){
  if(previous.factory!==factory||previous.signal!==signal||previous.prepareTimeoutMs!==prepareTimeoutMs||previous.stopTimeoutMs!==stopTimeoutMs)throw new Error('Native platform web host already has original capabilities');
  return;
 }
 Object.defineProperty(globalThis,key,{value:Object.freeze({factory,signal,prepareTimeoutMs,stopTimeoutMs}),writable:false,configurable:false});
}
function getOriginalPlatformWebHostFactory(){return globalThis[key];}
function beginOriginalPlatformWebHostPreparation(){
 // Seal synchronously even when absent or when a separate original owner will
 // bypass construction. Later registration cannot renew a failed preparation.
 if(!globalThis[consumed])Object.defineProperty(globalThis,consumed,{value:true,writable:false,configurable:false});
 return getOriginalPlatformWebHostFactory();
}
const capture=(value,allowed,required=allowed)=>{
 if(!value||typeof value!=='object'||Array.isArray(value)||types.isProxy(value))throw failure();
 const d=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(d);
 if(keys.some(k=>typeof k!=='string'||!allowed.includes(k)||!Object.hasOwn(d[k],'value'))||required.some(k=>!Object.hasOwn(d,k))||allowed.some(k=>k in value&&!Object.hasOwn(d,k)))throw failure();
 return Object.fromEntries(keys.map(k=>[k,d[k].value]));
};
function data(value,seen=new Set(),depth=0,size={nodes:0}){
 if(value===null||['string','boolean','undefined'].includes(typeof value)||typeof value==='number'&&Number.isFinite(value))return value;
 if(!value||typeof value!=='object'||types.isProxy(value)||seen.has(value)||depth>64||++size.nodes>10000)throw failure();
 const d=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(d);if(keys.some(k=>typeof k!=='string'||!Object.hasOwn(d[k],'value')))throw failure();
 seen.add(value);let result;
 if(Array.isArray(value)){const n=d.length.value;if(keys.length!==n+1||keys.some(k=>k!=='length'&&(!/^(0|[1-9]\d*)$/.test(k)||Number(k)>=n)))throw failure();result=Array.from({length:n},(_,i)=>data(d[i].value,seen,depth+1,size));}
 else result=Object.fromEntries(keys.map(k=>[k,data(d[k].value,seen,depth+1,size)]));
 seen.delete(value);return Object.freeze(result);
}
const callable=value=>{if(typeof value!=='function'||types.isProxy(value))throw failure();return value;};
// Explicit executable configuration connects the host's OWNED native bindings
// to selected providers. Registration captures data/functions but invokes none;
// no environment key, model, price, account, consent or deadline is inferred.
function registerOriginalNativePlatformWebHostConfiguration(input,options){
 if(!input||typeof input!=='object'||types.isProxy(input))throw failure();
 const previous=nativeConfigurations.get(input);if(previous){registerOriginalPlatformWebHostFactory(previous,options);return;}
 const o=capture(input,['deployment','providers','authorizeCredentialAccess','bindingStopTimeoutMs','image','nativeObserverIdentity','optionalCredentialProviderIds'],['deployment','providers','authorizeCredentialAccess','bindingStopTimeoutMs']),authorizeCredentialAccess=callable(o.authorizeCredentialAccess);
 if(!Number.isSafeInteger(o.bindingStopTimeoutMs)||o.bindingStopTimeoutMs<1||o.bindingStopTimeoutMs>30000)throw failure();
 const deployment=capture(o.deployment,['database','runtime','authorizeRoleAccess','sealAndDrainIngress','ownedTaskIngress','prepareTimeoutMs','stopTimeoutMs','observerSigning','observerChannel'],['database','runtime','authorizeRoleAccess','prepareTimeoutMs','stopTimeoutMs']);
 if(Object.hasOwn(deployment,'ownedTaskIngress')?(deployment.ownedTaskIngress!==true||Object.hasOwn(deployment,'sealAndDrainIngress')):typeof deployment.sealAndDrainIngress!=='function')throw failure();
 let observerChannel;
 if(Object.hasOwn(deployment,'observerChannel')){
  const p=capture(deployment.observerChannel,['policy','pins','clock','verifyAgentOriginal']);
  require('../../contracts/ai/v1/observer-channel.cjs').createPinnedObserverSignatureChecker(p.policy,p.pins);
  const pin=original=>{const v=capture(original,['peerId','keyId','publicKey','spkiSha256']);return Object.freeze(Object.assign(Object.create(null),data({peerId:v.peerId,keyId:v.keyId,spkiSha256:v.spkiSha256}),{publicKey:require('node:crypto').createPublicKey({key:v.publicKey.export({type:'spki',format:'der'}),type:'spki',format:'der'})}));};
  observerChannel=Object.freeze({policy:data(p.policy),pins:Object.freeze(Object.assign(Object.create(null),{requester:pin(p.pins.requester),responder:pin(p.pins.responder)})),clock:callable(p.clock).bind(deployment.observerChannel),verifyAgentOriginal:callable(p.verifyAgentOriginal).bind(deployment.observerChannel)});
 }
 let observerSigning;
 if(Object.hasOwn(deployment,'observerSigning')){
  const p=capture(deployment.observerSigning,['policy','identity','clock','authorizeSigning','sign','stop']);
  const context=data({policy:p.policy,identity:p.identity});
  observerSigning=Object.freeze({...context,...Object.fromEntries(['clock','authorizeSigning','sign','stop'].map(k=>[k,callable(p[k]).bind(deployment.observerSigning)]))});
 }
 let nativeObserverIdentity;
 if(Object.hasOwn(o,'nativeObserverIdentity')){
  if(observerSigning)throw failure();
  const p=capture(o.nativeObserverIdentity,['policy','identity','clock','authorizeSigning','authorizeIdentityAccess']);
  nativeObserverIdentity=Object.freeze({...data({policy:p.policy,identity:p.identity}),...Object.fromEntries(['clock','authorizeSigning','authorizeIdentityAccess'].map(k=>[k,callable(p[k]).bind(o.nativeObserverIdentity)]))});
 }
 const runtime=capture(deployment.runtime,['taskCatalog','policies','budgetBindings','operatingBudget','authorize','getRuntimes','catalogAdapters','administrativeAgentReadiness'],['taskCatalog','policies','budgetBindings','operatingBudget','authorize']);
 const declarations=data(Object.fromEntries(['taskCatalog','policies','budgetBindings','operatingBudget','catalogAdapters'].filter(k=>Object.hasOwn(runtime,k)).map(k=>[k,runtime[k]])));
 const authorize=callable(runtime.authorize),getRuntimes=Object.hasOwn(runtime,'getRuntimes')?callable(runtime.getRuntimes):undefined;
 let administrativeAgentReadiness;
 if(Object.hasOwn(runtime,'administrativeAgentReadiness')){
  const p=capture(runtime.administrativeAgentReadiness,['checkCredential','checkModelAvailability']);
  administrativeAgentReadiness=Object.freeze(Object.fromEntries(Object.entries(p).map(([k,fn])=>[k,callable(fn).bind(runtime.administrativeAgentReadiness)])));
 }
 let image;
 if(Object.hasOwn(o,'image')){
  const p=capture(o.image,['models','pricing','credentialRef','transport','preflight','priceUsage','checkCredential','checkModelAvailability','stop','stopTimeoutMs']),transport=capture(p.transport,['create']);
  if(!Number.isSafeInteger(p.stopTimeoutMs)||p.stopTimeoutMs<1||p.stopTimeoutMs>30000)throw failure();
  image=Object.freeze({...data({models:p.models,pricing:p.pricing,credentialRef:p.credentialRef,stopTimeoutMs:p.stopTimeoutMs}),transport:Object.freeze({create:callable(transport.create)}),...Object.fromEntries(['preflight','priceUsage','checkCredential','checkModelAvailability','stop'].map(k=>[k,callable(p[k])]))});
 }
 const database=data(deployment.database),authorizeRoleAccess=callable(deployment.authorizeRoleAccess),ingress=Object.hasOwn(deployment,'ownedTaskIngress')?Object.freeze({ownedTaskIngress:true}):Object.freeze({sealAndDrainIngress:callable(deployment.sealAndDrainIngress)});
 const schemas=NATIVE_PROVIDER_SCHEMAS,providers=capture(o.providers,['stopTimeoutMs',...Object.keys(schemas)],['stopTimeoutMs']),providerIds=Object.keys(schemas).filter(id=>Object.hasOwn(providers,id));
 if(!providerIds.length||!Number.isSafeInteger(providers.stopTimeoutMs)||providers.stopTimeoutMs<1||providers.stopTimeoutMs>30000)throw failure();
 const optionalCredentialProviderIds=data(o.optionalCredentialProviderIds??[]);
 if(!Array.isArray(optionalCredentialProviderIds)||new Set(optionalCredentialProviderIds).size!==optionalCredentialProviderIds.length||optionalCredentialProviderIds.some(id=>!providerIds.includes(id)))throw failure();
 const selected={};for(const id of providerIds){
  const common=['models','preflight','priceUsage','authorizeMetadataRead','credentialTimeoutMs','callTimeoutMs','maxRequestBytes','maxResponseBytes'],account=schemas[id].account;
  if(types.isProxy(providers[id]))throw failure();const counted=schemas[id].countedReservation&&Object.hasOwn(providers[id],'requestReservation'),fields=counted?common.filter(k=>!['preflight','priceUsage'].includes(k)):common;
  const p=capture(providers[id],[...fields,...account,...(counted?['requestReservation']:[])],[...fields.filter(k=>k!=='authorizeMetadataRead'),...account,...(counted?['requestReservation']:[])]);
  const values=data(Object.fromEntries(['models','credentialTimeoutMs','callTimeoutMs','maxRequestBytes','maxResponseBytes',...account].map(k=>[k,p[k]])));
  let pricing;
  if(counted){const r=capture(p.requestReservation,['revision','pricingSelections','authorizeTokenCount','authorizeCountedReservation']);pricing={requestReservation:Object.freeze({...data({revision:r.revision,pricingSelections:r.pricingSelections}),authorizeTokenCount:callable(r.authorizeTokenCount).bind(p.requestReservation),authorizeCountedReservation:callable(r.authorizeCountedReservation).bind(p.requestReservation)})};}
  else pricing={preflight:callable(p.preflight),priceUsage:callable(p.priceUsage)};
  selected[id]=Object.freeze({...values,...pricing,...(Object.hasOwn(p,'authorizeMetadataRead')?{authorizeMetadataRead:callable(p.authorizeMetadataRead)}:{})});
 }
 const bindingStopTimeoutMs=o.bindingStopTimeoutMs,providerStopTimeoutMs=providers.stopTimeoutMs,prepareTimeoutMs=deployment.prepareTimeoutMs,stopTimeoutMs=deployment.stopTimeoutMs;
 const factory=context=>{
  const c=capture(context,['signal','createNativePlatformBindings']);if(!(c.signal instanceof AbortSignal)||c.signal.aborted)throw failure();callable(c.createNativePlatformBindings);
  const bindings=c.createNativePlatformBindings({providerIds:[...providerIds],...(optionalCredentialProviderIds.length?{optionalCredentialProviderIds}:{}),authorizeCredentialAccess,stopTimeoutMs:bindingStopTimeoutMs,...(nativeObserverIdentity?{observerIdentity:nativeObserverIdentity}:{})});
  const signing=observerSigning??bindings.observerSigning;if(nativeObserverIdentity&&!signing)throw failure();
  const nativeProviders={stopTimeoutMs:providerStopTimeoutMs};
  for(const id of providerIds)nativeProviders[id]={...selected[id],credentialRef:bindings.credentialRefs[id],readCredential:bindings.readCredential.bind(bindings),resolveAddress:bindings.resolveAddress.bind(bindings)};
  return{database,authorizeRoleAccess,...ingress,prepareTimeoutMs,stopTimeoutMs,...(signing?{observerSigning:signing}:{}),...(observerChannel?{observerChannel}:{}),runtime:{...declarations,authorize,...(getRuntimes?{getRuntimes}:{}),...(administrativeAgentReadiness?{administrativeAgentReadiness}:{}),nativeProviders,...(image?{image}:{})}};
 };
 registerOriginalPlatformWebHostFactory(factory,options);nativeConfigurations.set(input,factory);
}
module.exports={registerOriginalPlatformWebHostFactory,getOriginalPlatformWebHostFactory,beginOriginalPlatformWebHostPreparation,registerOriginalNativePlatformWebHostConfiguration};
