'use strict';
const {ContractError}=require('../../contracts/ai/v1/core.cjs');
const {checkModelMetadata}=require('./model-metadata-readiness.cjs');
const {performance}=require('node:perf_hooks');

// One bounded observation per active provider, independently cancellable. Never
// let a late response restore availability or let one provider delay the others.
async function observeProvider({credential,models,checkCredential,checkModelAvailability,timeoutMs,signal}){
 const controller=new AbortController(),deadline=performance.now()+timeoutMs;let timer,rejectWait,stoppedCode,stage='startup-model';
 const retired=new Promise((_,reject)=>{rejectWait=reject;});void retired.catch(()=>{});
 const stop=code=>{stoppedCode??=code;controller.abort();rejectWait(new ContractError(stoppedCode,'Provider readiness unavailable'));};
 const abort=()=>stop('cancelled');signal.addEventListener('abort',abort,{once:true});
 const check=()=>{const code=stoppedCode??(signal.aborted?'cancelled':performance.now()>=deadline?'deadline':null);if(code)throw new ContractError(code,'Provider readiness unavailable');};
 const wait=async work=>{
  check();const result=await Promise.race([Promise.resolve().then(()=>{check();return work();}),retired]);check();return result;
 };
 try{
  if(signal.aborted)abort();
  timer=setTimeout(()=>stop('deadline'),timeoutMs);
  const modelMetadata=[];
  for(const model of models)modelMetadata.push(await wait(()=>checkModelMetadata(checkModelAvailability,{...credential,model,signal:controller.signal})));
  stage='startup-credential';
  if(await wait(()=>checkCredential({...credential,signal:controller.signal}))!==true)throw new ContractError('credentials','Provider readiness unavailable');
  return {providerId:credential.providerId,status:'available',modelMetadata};
 }catch(error){
  // Only provider calls are inside this catch; no configuration, storage,
  // operating-budget or observer-channel verification can be downgraded here.
  const code=stoppedCode??(error instanceof ContractError&&['credentials','permissions','deadline','cancelled'].includes(error.code)?error.code:'credentials');
  return {providerId:credential.providerId,status:'unavailable',stage,code,modelMetadata:[]};
 }finally{clearTimeout(timer);controller.abort();signal.removeEventListener('abort',abort);}
}
module.exports={observeProvider};
