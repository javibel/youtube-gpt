'use strict';
const {openaiProviderId}=require('./web-provider-profiles.json');
// Deliberately never accepts an error object, credential reference, model,
// request/response, headers or message. Logging cannot change admission.
function runtimeDiagnostic(providerId,stage,code){
 const event={
  providerId:['anthropic',openaiProviderId,'ideogram'].includes(providerId)?providerId:'unknown',
  stage:['startup','startup-model','startup-credential','admission'].includes(stage)?stage:'unknown',
  code:['ready','credentials','permissions','deadline','cancelled','provider_unavailable'].includes(code)?code:'unknown',
 };
 try{console.error('[ai-runtime]',event);}catch{/* Diagnostics confer no authority. */}
}
module.exports={runtimeDiagnostic};
