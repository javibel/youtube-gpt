'use strict';
const assert=require('node:assert/strict');
const {load}=require('./route-harness.cjs');
const {taskFixture}=require('./task-fixture.cjs');
const prediction={estimatedViews:{low:100,mid:400,high:900},estimatedEngagement:10.3,titleScore:70,seoScore:65,viralPotential:'medium',strengths:['Synthetic strength'],weaknesses:['Synthetic weakness'],suggestion:'Synthetic advice'};
const videos=[100,200,900].map((views,i)=>({id:'synthetic-'+i,snippet:{title:'Synthetic video '+i,publishedAt:'2026-09-01T00:00:00Z',tags:['synthetic'],description:'Synthetic description'},statistics:{viewCount:String(views),likeCount:String(views/10),commentCount:'1'},contentDetails:{duration:'PT2M30S'}}));
function harness(options={}){
 const requests=[];
 const runtime=taskFixture({taskType:'youtube.performance-prediction',controlUnavailable:options.noKey,respond:async()=>{requests.push({url:'synthetic:provider',body:runtime.calls.at(-1)});if(options.transportError)throw Error('Synthetic failure');if(options.providerStatus&&options.providerStatus!==200)throw {status:options.providerStatus};return {content:[{type:'text',text:options.text??JSON.stringify(prediction)}],stop_reason:options.stopReason??'end_turn'};}});
 if(options.retained!==undefined){const original=runtime.getMessagesTask.bind(runtime);runtime.getMessagesTask=async identity=>{
  assert.equal(identity.operationKey,'synthetic-retained');const task=await original(identity);
  task.retrieve=async(parameters,{signal})=>{assert.match(parameters.messages[0].content,/Synthetic proposal/);assert.ok(signal);requests.push({url:'synthetic:retained'});return options.retained;};return task;
 };}
 const route=load('app/api/predictor/route.ts',{
  '@/lib/ai/task-runtime':runtime,
  'next/server':{NextResponse:Response},'@/auth':{auth:async()=>options.anonymous?null:{user:{id:'synthetic'}}},
  '@/lib/plans':{getUserPlan:async()=>options.free?'free':'pro',isPaid:plan=>plan!=='free'},
  '@/lib/prisma':{prisma:{youtubeToken:{findUnique:async query=>{assert.equal(query.where.userId,'synthetic');return options.noChannel?null:{channelId:'synthetic',channelName:'Synthetic channel',subscribers:1000};}}}},
  '@/lib/youtube-auth':{getAccessToken:async()=>options.noToken?null:'synthetic-not-a-token'},
 },{Error,process:{env:options.noKey?{}:{ANTHROPIC_API_KEY:'synthetic-not-a-key'}},fetch:async(url,init)=>{
  requests.push({url,body:init?.body?JSON.parse(init.body):null});const parsed=new URL(url);
  if(parsed.hostname==='www.googleapis.com'){
   assert.equal(init.headers.Authorization,'Bearer synthetic-not-a-token');
   if(parsed.pathname==='/youtube/v3/search')return Response.json({items:(options.videos??videos).map(v=>({id:{videoId:v.id}}))},{status:options.searchStatus??200});
   assert.equal(parsed.pathname,'/youtube/v3/videos');return Response.json({items:options.videos??videos},{status:options.videosStatus??200});
  }
  throw Error('Unexpected external URL: '+url);
 }});
 async function run(body={title:'Synthetic proposal',description:'Synthetic description',tags:'synthetic',lang:'es'},headers={}){const r=await route.POST(new Request('https://example.invalid/api/predictor',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};}
 return {run,requests};
}
const results=[];
async function test(name,fn,known=false){try{await fn();results.push({name,status:known?'KNOWN_DEFECT_REPRODUCED':'PASS'});}catch(error){results.push({name,status:'FAIL',error:error.message});}}
(async()=>{
 for(const leading of ['', '\n'])for(const opening of ['', '\n'])await test('fenced prediction preserves every field: '+JSON.stringify({leading,opening}),async()=>{
  const text=leading+'```json'+opening+JSON.stringify(prediction)+'\n```';
  const h=harness({text}),r=await h.run();assert.equal(r.status,200);assert.deepEqual(r.body.prediction,prediction);assert.equal(h.requests.filter(q=>q.url==='synthetic:provider').length,1);
 });
 for(const headers of [
  {'X-Predictor-Recovery':'retained-only-v1'}, {'X-Predictor-Recovery':'fresh','Idempotency-Key':'synthetic-retained'},
  {'X-Predictor-Recovery':'','Idempotency-Key':'synthetic-retained'}, {'Idempotency-Key':'invalid key'}, {'Idempotency-Key':''},
 ])await test('invalid recovery cannot obtain channel/token or start a task: '+JSON.stringify(headers),async()=>{
  const h=harness();assert.equal((await h.run(undefined,headers)).status,400);assert.equal(h.requests.length,0);
 });
 for(const options of [{},{retained:null}])await test('absent retained result/retriever cannot fall back to fresh admission '+JSON.stringify(options),async()=>{
  const h=harness(options);const r=await h.run(undefined,{'X-Predictor-Recovery':'retained-only-v1','Idempotency-Key':'synthetic-retained'});
  assert.equal(r.status,503);assert.deepEqual(r.body,{error:'prediction_unconfirmed',retryMayConsume:false});assert.equal(h.requests.filter(r=>r.url==='synthetic:provider').length,0);
 });
 await test('retained result uses original input and request signal without invoking create',async()=>{
  const h=harness({retained:{content:[{type:'text',text:JSON.stringify(prediction)}]}});
  const r=await h.run(undefined,{'X-Predictor-Recovery':'retained-only-v1','Idempotency-Key':'synthetic-retained'});
  assert.equal(r.status,200);assert.deepEqual(r.body.prediction,prediction);assert.equal(h.requests.filter(r=>r.url==='synthetic:retained').length,1);assert.equal(h.requests.filter(r=>r.url==='synthetic:provider').length,0);
 });
 for(const [name,options,body,status] of [
  ['anonymous blocked',{anonymous:true},undefined,401],['free plan blocked',{free:true},undefined,403],['empty title blocked',{}, {title:' '},400],['missing channel blocked',{noChannel:true},undefined,400],['expired token blocked',{noToken:true},undefined,401],
 ])await test(name,async()=>{const h=harness(options);assert.equal((await h.run(body)).status,status);assert.equal(h.requests.length,0);});
 for(const body of [{title:42},{title:{}},{title:'Synthetic',description:[]},{title:'Synthetic',tags:42},null])await test('invalid input controlled: '+JSON.stringify(body),async()=>{const h=harness();assert.equal((await h.run(body)).status,400);assert.equal(h.requests.length,0);});
 await test('computed baseline and response preserved',async()=>{assert.deepEqual(await harness().run(),{status:200,body:{prediction,baseline:{avgViews:400,medianViews:200,avgEngagement:10.3,topVideoViews:900,topVideoTitle:'Synthetic video 2',videoCount:3,subscribers:1000}}});});
 await test('English evaluation instruction',async()=>{const h=harness();await h.run({title:'Synthetic',lang:'en'});assert.match(h.requests[2].body.messages[0].content,/bullet points in en/);});
 await test('insufficient videos prevents AI request',async()=>{const h=harness({videos:videos.slice(0,2)});assert.equal((await h.run()).body.error,'not_enough_videos');assert.equal(h.requests.length,2);});
 await test('YouTube search failure controlled',async()=>{const h=harness({searchStatus:503});assert.equal((await h.run()).body.error,'youtube_api_error');assert.equal(h.requests.length,1);});
 await test('missing task control cannot trigger provider',async()=>{const h=harness({noKey:true});assert.equal((await h.run()).status,503);assert.equal(h.requests.length,2);});
 await test('provider error controlled',async()=>{assert.equal((await harness({providerStatus:429}).run()).status,500);});
 await test('provider transport failure controlled',async()=>{assert.equal((await harness({transportError:true}).run()).body.error,'prediction_failed');});
 await test('fenced JSON accepted',async()=>{assert.deepEqual((await harness({text:'```json\n'+JSON.stringify(prediction)+'\n```'}).run()).body.prediction,prediction);});
 await test('malformed JSON rejected',async()=>{assert.equal((await harness({text:'invalid'}).run()).status,500);});
 await test('malformed nested JSON rejected',async()=>{assert.equal((await harness({text:'prefix {broken} suffix'}).run()).status,500);});
 await test('null prediction rejected',async()=>{assert.equal((await harness({text:'null'}).run()).status,500);});
 await test('out of range prediction rejected',async()=>{assert.equal((await harness({text:JSON.stringify({...prediction,titleScore:900})}).run()).status,500);});
 await test('truncated prediction rejected',async()=>{assert.equal((await harness({stopReason:'max_tokens'}).run()).status,500);});
 await test('reversed predicted range rejected',async()=>{assert.equal((await harness({text:JSON.stringify({...prediction,estimatedViews:{low:100,mid:50,high:900}})}).run()).status,500);});
 console.log(JSON.stringify({scope:'actual predictor route and baseline arithmetic; synthetic YouTube OAuth and provider fixtures',results},null,2));if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
})();
