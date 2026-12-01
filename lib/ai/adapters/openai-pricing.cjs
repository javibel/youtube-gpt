'use strict';
// Standard/global Responses pricing, verified 2026-12-01:
// https://developers.openai.com/api/docs/pricing
// https://developers.openai.com/api/docs/guides/prompt-caching
const {createHash}=require('node:crypto');
const {ContractError}=require('../../../contracts/ai/v1/core.cjs');
const REVISION='openai-public-2026-12-01';
// USD micros per million tokens: ordinary input, output, read, 30m write, 12h write.
const RATES=Object.freeze(Object.fromEntries(Object.entries({
 'gpt-6.1-terra':[1000000,5000000,50000,1250000,2500000],
 'gpt-6-luna':[100000,500000,10000,125000,250000],
 'gpt-6.2-sol':[2000000,10000000,100000,2500000,5000000]
}).map(([k,v])=>[k,Object.freeze(v)])));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const digest=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex');
const keys=(o,allowed)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.includes(k));
const fail=code=>{throw new ContractError(code,'OpenAI pricing scope unavailable');};
const cost=(rates,input,output,read=0,write30=0,write12=0)=>{
 const long=input+read+write30+write12>272000;
 const numerator=(BigInt(input)*BigInt(rates[0])+BigInt(read)*BigInt(rates[2])+BigInt(write30)*BigInt(rates[3])+BigInt(write12)*BigInt(rates[4]))*BigInt(long?2:1)+BigInt(output)*BigInt(rates[1])*(long?3n:2n)/2n;
 const value=(numerator+999999n)/1000000n;if(value>BigInt(Number.MAX_SAFE_INTEGER))fail('quota');return Number(value);
};
function createOpenAIPricing(){
 const quotes=new WeakMap();let breached=false;
 function preflight({payload,request,snapshot,signal}){
  if(signal?.aborted)fail('cancelled');
  const rates=Object.hasOwn(RATES,snapshot.model)?RATES[snapshot.model]:null;
  if(breached)fail('quota');
  if(!rates||snapshot.providerId!=='openai'||payload.model!==snapshot.model||request.budget.currency!=='USD')fail('configuration');
  if(payload.service_tier!=='default'||payload.prompt_cache_options?.ttl!=='30m'||payload.tools||request.toolPolicy.maxCalls!==0||request.toolPolicy.allowed.length)fail('capability');
  // No token-count endpoint or image download. Text reservation is a deliberately
  // generous UTF-8 byte estimate, not a provider-verified token count. Images
  // reserve the entire model input context; no dimensions are guessed from URLs.
  const vision=payload.input.some(m=>m.content.some(p=>p.type==='input_image'));
  const input=vision?922000:Buffer.byteLength(JSON.stringify(payload),'utf8')*2+4096;
  const output=payload.max_output_tokens;
  if(!count(output)||output<1||output>128000||input>922000)fail('quota');
  const upperBoundMicros=cost(rates,0,output,0,input);
  if(upperBoundMicros>request.budget.maxCostMicros)fail('quota');
  const quote=Object.freeze({upperBoundMicros,currency:'USD',priceVersion:REVISION+':'+snapshot.model+':standard-global-cache30m',estimated:true,upperBoundVerified:false});
  quotes.set(quote,{model:snapshot.model,digest:digest(payload),input,output});return quote;
 }
 function priceUsage({snapshot,quote,openai}){
  const pin=quotes.get(quote);if(!pin||pin.model!==snapshot.model||pin.digest!==digest(openai.request))fail('configuration');
  const upper=()=>({costMicros:quote.upperBoundMicros,currency:'USD',priceVersion:quote.priceVersion+':quote-upper-bound-v1',estimated:true});
  const r=openai.response,u=r?.usage,d=u?.input_tokens_details,o=u?.output_tokens_details;
  // Never discard an unknown billable dimension or treat absent counters as zero.
  // Reasoning is a subset of output_tokens, not an additional output bucket.
  if(r?.model!==pin.model||r.service_tier!=null&&r.service_tier!=='default'||openai.toolUseObserved||
   !keys(u,['input_tokens','output_tokens','total_tokens','input_tokens_details','output_tokens_details'])||
   !keys(d,['cached_tokens','cache_write_tokens','cache_write_tokens_details'])||
   o!=null&&(!keys(o,['reasoning_tokens'])||!count(o.reasoning_tokens)||o.reasoning_tokens>u.output_tokens)||
   ![u.input_tokens,u.output_tokens,d.cached_tokens,d.cache_write_tokens].every(count)||
   d.cached_tokens+d.cache_write_tokens>u.input_tokens||u.total_tokens!=null&&u.total_tokens!==u.input_tokens+u.output_tokens)return upper();
  let write30=0,write12=0;
  const w=d.cache_write_tokens_details;
  if(w!=null){if(!keys(w,['ttl_30m_tokens','ttl_12h_tokens'])||![w.ttl_30m_tokens,w.ttl_12h_tokens].every(count)||w.ttl_30m_tokens+w.ttl_12h_tokens!==d.cache_write_tokens)return upper();write30=w.ttl_30m_tokens;write12=w.ttl_12h_tokens;}
  else if(d.cache_write_tokens)return upper();
  const costMicros=cost(RATES[pin.model],u.input_tokens-d.cached_tokens-d.cache_write_tokens,u.output_tokens,d.cached_tokens,write30,write12);
  breached=breached||u.input_tokens>pin.input||u.output_tokens>pin.output||costMicros>quote.upperBoundMicros||write12>0;
  return {costMicros,currency:'USD',priceVersion:quote.priceVersion,estimated:false,...(breached?{reservationPolicyBreached:true}:{})};
 }
 return Object.freeze({preflight,priceUsage});
}
module.exports={createOpenAIPricing,REVISION,RATES,PROVIDER_ID:'openai'};
