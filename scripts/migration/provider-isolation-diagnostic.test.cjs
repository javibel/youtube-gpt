'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./provider-isolation-fixture.cjs');
test('startup and admission emit only bounded provider/stage/code, including timeout',async()=>{
 const original=console.error,logs=[];console.error=(...args)=>logs.push(args);
 try{
  for(const [failure,stage,code]of [['model','startup-model','credentials'],['credential','startup-credential','credentials'],['hang','startup-model','deadline']]){
   const h=fixture({failure}),start=logs.length;await h.start();await assert.rejects(h.invoke('public.seo-tip'),{code:'provider_unavailable'});
   assert.deepEqual(logs.slice(start),[
    ['[ai-runtime]',{providerId:'anthropic',stage:'startup',code:'ready'}],
    ['[ai-runtime]',{providerId:'openai',stage,code}],
    ['[ai-runtime]',{providerId:'openai',stage:'admission',code:'provider_unavailable'}],
   ]);
  }
  const {runtimeDiagnostic}=require('../../lib/ai/runtime-diagnostic.cjs');runtimeDiagnostic('PRIVATE key','PRIVATE headers','PRIVATE body');
  assert.deepEqual(logs.at(-1),['[ai-runtime]',{providerId:'unknown',stage:'unknown',code:'unknown'}]);
  assert.doesNotMatch(JSON.stringify(logs),/PRIVATE|Authorization|synthetic-secret|credentialRef|headers|body/);
  console.error=()=>{throw Error('Broken sink');};assert.doesNotThrow(()=>runtimeDiagnostic('openai','admission','provider_unavailable'));
 }finally{console.error=original;}
});
