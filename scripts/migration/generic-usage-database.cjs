'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{load}=require('./route-harness.cjs');
module.exports=async function(prisma,results){
 const accounts=await require('./native-generation-account-fixture.cjs')(prisma,'generic-usage',4),users=accounts.users;
 const plans=load('lib/plans.ts',{'@/lib/prisma':{prisma}}),quota=require('./generation-quota-fixture.cjs')(prisma),{TEMPLATES}=load('utils/prompts.js');
 try{
  await prisma.subscription.createMany({data:users.map(user=>({userId:user.id,plan:'pro',status:'active',stripeCustomerId:'manual_admin',currentPeriodEnd:new Date(Date.now()+86400000)}))});await accounts.issue();
  for(let i=0;i<users.length;i++){
   const user=users[i],extension=i>=2,keyed=i%2===1;let reply,models=0;
   const original=load('app/api/generate/route.ts',{'node:crypto':crypto,'@/auth':{auth:async()=>extension?null:{user:{id:user.id,email:user.email}}},'@/lib/prisma':{prisma},'@/lib/plans':plans,'@/lib/generation-quota':quota,'@/lib/text-generation-attempt':require('./text-generation-attempt-fixture.cjs')(prisma,plans),'@/lib/youtube-topic':{readVideoTopic:async()=>null},'@/utils/prompts':load('utils/prompts.js'),'@/lib/channel-context':{getChannelContext:async()=>null},'@/lib/lifecycle-trigger':{triggerConversionEmail:async()=>{}},'@/lib/ai/task-runtime':{getMessagesTask:async()=>({create:async()=>{models++;return reply;}})}},{Date,Headers,TextEncoder,AbortController});const route={POST:request=>original.POST(extension?accounts.request(user,request):request)};
   const request=key=>new Request('https://example.invalid/api/generate',{method:'POST',headers:{'content-type':'application/json',...(keyed?{'Idempotency-Key':key}:{})},body:JSON.stringify({template:'title',inputs:{tema:'Synthetic usage'},lang:'en'})});
   let n=0;for(const candidate of [{},{usage:{}},{usage:{output_tokens:null}},{incomplete:true}]){
    reply={content:[{text:'Unknown usage'}],...candidate};const response=await route.POST(request('unknown-'+n)),body=await response.json();n++;
    assert.equal(response.status,502);assert.deepEqual(body,{error:'Generation result unavailable'});assert.equal(models,n);assert.equal(await prisma.generation.count({where:{userId:user.id}}),0);assert.equal(await prisma.textGenerationAttempt.count({where:{userId:user.id,state:'pending'}}),n);
    if(keyed){assert.equal((await route.POST(request('unknown-'+(n-1)))).status,503);assert.equal(models,n);assert.equal(await prisma.generation.count({where:{userId:user.id}}),0);assert.equal(await prisma.textGenerationAttempt.count({where:{userId:user.id,state:'pending'}}),n);}
   }
   reply={content:[{text:'Synthetic measured zero'}],usage:{output_tokens:0}};const response=await route.POST(request('measured-zero'));assert.equal(response.status,200);assert.deepEqual(await response.json(),{content:'Synthetic measured zero',truncated:false});assert.equal(models,5);
   const row=await prisma.generation.findFirst({where:{userId:user.id}});assert.equal(row.userId,user.id);assert.equal(await prisma.generation.count({where:{userId:user.id}}),1);assert.equal(row.tokensUsed,0);assert.equal(row.output,'Synthetic measured zero');assert.equal(await prisma.textGenerationAttempt.count({where:{userId:user.id,state:'pending'}}),4);assert.equal(await prisma.textGenerationAttempt.count({where:{userId:user.id,state:'complete'}}),1);
   if(keyed){const replay=await route.POST(request('measured-zero'));assert.equal(replay.status,200);assert.equal(models,5);assert.equal(await prisma.generation.count({where:{userId:user.id}}),1);}
   results.push('native original '+(extension?'extension':'web')+' '+(keyed?'keyed':'keyless')+' generic text rejects absent/empty/null and partial unknown usage with502 and zero history; uncertain replies retain four real pending quota slots; explicit measured zero atomically completes one separate slot'+(keyed?'; unknown keyed retry without retrieve returns503 with zero further model calls; confirmed business replay precedes another model':'')+'; exact owner retained');
  }
 }finally{for(const user of users)await prisma.$executeRawUnsafe('DELETE FROM rate_limits WHERE key=$1','generate:'+user.id);await prisma.user.deleteMany({where:{id:{in:users.map(x=>x.id)}}});}
};
