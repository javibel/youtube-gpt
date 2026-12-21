'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Module=require('node:module'),ts=require('typescript');
const {validate}=require('./isolation.cjs');
const runtime=require('./payment-fixtures.cjs');
const repo=path.resolve(__dirname,'../..');
const {config, context} = require('./offline-isolation-fixture.cjs')();
validate(config,{...context,environment:process.env});
function compile(relative){
 const file=path.join(repo,relative),entry=new Module(file,module);
 entry.filename=file;entry.paths=Module._nodeModulePaths(path.dirname(file));
 entry._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,file);
 return entry.exports;
}
const pricing=compile('lib/pricing.ts');
const user={id:'synthetic',email:'synthetic@example.invalid',name:'Synthetic',subscription:null};
const subscriptionWrites=[];
const mocks={'@/auth':{auth:async()=>({user:{id:user.id,email:user.email}})},
 '@/lib/prisma':{prisma:{...require('./cancellation-store-fixture.cjs')(user,{onWrite:async args=>{subscriptionWrites.push(args);}})}},
 '@/lib/stripe':{stripe:{...runtime.stripe,
  customers:{create:async (params,options)=>{assert.equal(params.email,user.email);assert.equal(options.idempotencyKey,'ytv-checkout-customer:'+user.id);return {id:'cus_synthetic',object:'customer'};}},
  checkout:{sessions:{create:async (params,options)=>{assert.equal(params.customer,'cus_synthetic');assert.equal(params.mode,'subscription');assert.equal(params.locale,'es');assert.equal(params.metadata.userId,user.id);assert.equal(params.subscription_data.trial_period_days,7);assert.equal(options.idempotencyKey,'ytv-checkout-session:'+params.metadata.checkoutAttemptId);return {id:'cs_live_Synthetic123',object:'checkout.session',status:'open',url:'https://checkout.stripe.com/c/pay/cs_live_Synthetic123#fixture'};}}},
 }},
 '@/lib/checkout-contract':compile('lib/checkout-contract.ts'),
 '@/lib/i18n':require('./route-harness.cjs').load('lib/i18n/index.ts'),
 '@/lib/monetization-funnel':{trackCheckoutStarted(){}},
 '@/lib/pricing':pricing,
 '@/lib/plans':{isPaidStatus:status=>['active','trialing'].includes(status)},
 'next/server':{NextResponse:Response}};
const originalLoad=Module._load,originalFetch=global.fetch,oldPrice=process.env.STRIPE_PRO_PRICE_ID;
let externalAttempts=0;
Module._load=function(name,...args){
 if(Object.hasOwn(mocks,name))return mocks[name];
 if(['stripe','http','https','net','tls','child_process','node:http','node:https','node:net','node:tls','node:child_process'].includes(name)){
  externalAttempts++;throw Error('External dependency forbidden');
 }
 return originalLoad.call(this,name,...args);
};
global.fetch=()=>{externalAttempts++;throw Error('Network forbidden');};
(async()=>{try{
 mocks['@/lib/founder-offer']=compile('lib/founder-offer.ts');
 mocks['@/lib/checkout-session']=compile('lib/checkout-session.ts');
 const {POST}=compile('app/api/stripe/checkout/route.ts');
 runtime.configureOffline({config,context,paymentFixtures:[
  {operation:'subscriptions.list',args:[{customer:'cus_synthetic',status:'all',limit:10}],result:{data:[{id:'sub_synthetic',customer:'cus_synthetic',status:'active',cancel_at_period_end:false}],has_more:false}},
  {operation:'subscriptions.update',args:['sub_synthetic',{cancel_at_period_end:true}],result:{id:'sub_synthetic',customer:'cus_synthetic',status:'active',cancel_at_period_end:true}}
 ]});
 process.env.STRIPE_PRO_PRICE_ID='price_synthetic_monthly';
 const response=await POST(new Request('https://example.invalid/api/stripe/checkout',{
  method:'POST',headers:{'content-type':'application/json','x-vercel-ip-country':'ES'},
  body:JSON.stringify({plan:'monthly',lang:'es'})}));
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{userId:user.id,email:user.email,mode:'stripe',url:'https://checkout.stripe.com/c/pay/cs_live_Synthetic123#fixture'});
 user.subscription={id:'local_sub',userId:user.id,stripeCustomerId:'cus_synthetic',stripePriceId:null,plan:'pro',status:'active',cancelAtPeriodEnd:false,currentPeriodStart:null,currentPeriodEnd:null};
 mocks['@/lib/subscription-cancellation']=compile('lib/subscription-cancellation.ts');
 const {POST:cancel}=compile('app/api/stripe/cancel/route.ts');
 const cancelled=await cancel(new Request('https://example.invalid/api/stripe/cancel',{method:'POST'}));
 assert.equal(cancelled.status,200);assert.deepEqual(await cancelled.json(),{ok:true,userId:user.id,email:user.email,cancelAtPeriodEnd:true});
 assert.equal(subscriptionWrites.length,1);assert.equal(subscriptionWrites[0].where.userId,user.id);assert.deepEqual(subscriptionWrites[0].data,{cancelAtPeriodEnd:true});
 delete process.env.STRIPE_PRO_PRICE_ID;
 runtime.configureOffline({config,context,paymentFixtures:[
  {operation:'subscriptions.list',args:[{customer:'cus_synthetic',status:'all',limit:10}],result:{data:[{id:'sub_synthetic',customer:'cus_synthetic',status:'active',cancel_at_period_end:true}],has_more:false}}
 ]});
 user.subscription={...user.subscription,cancelAtPeriodEnd:false};
 const reconciled=await cancel(new Request('https://example.invalid/api/stripe/cancel',{method:'POST'}));
 assert.equal(reconciled.status,503);assert.deepEqual(await reconciled.json(),{error:'cancellation_unconfirmed'});
 assert.equal(subscriptionWrites.length,1);
 user.subscription={...user.subscription,stripeCustomerId:'cus_unconfigured'};
 const unconfigured=await cancel(new Request('https://example.invalid/api/stripe/cancel',{method:'POST'}));
 assert.equal(unconfigured.status,503);
 assert.equal(subscriptionWrites.length,1);
 assert.equal(externalAttempts,0);
 console.log('PASS: actual checkout and cancellation routes compose with Stripe-shaped checkout and explicit offline cancellation fixtures; no external effect');
}finally{
 runtime.reset();Module._load=originalLoad;global.fetch=originalFetch;
 if(oldPrice===undefined)delete process.env.STRIPE_PRO_PRICE_ID;else process.env.STRIPE_PRO_PRICE_ID=oldPrice;
}})().catch(error=>{console.error(error);process.exitCode=1;});
