'use strict';
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const Stripe = require('stripe');
const {load} = require('./route-harness.cjs');
const {couponId, env, founderStripeFixture} = require('./founder-stripe-fixture.cjs');

const sql = new DatabaseSync(':memory:');
sql.exec('CREATE TABLE attempts (userId TEXT PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE subscriptions (userId TEXT PRIMARY KEY, payload TEXT NOT NULL);');
const user = {id:'fixture_user',email:'fixture@example.invalid',name:'Fixture Account'};
const after = [], checkoutEvents = [];
const read = (table,id) => JSON.parse(sql.prepare('SELECT payload FROM '+table+' WHERE userId=?').get(id)?.payload ?? 'null');
const store = (table,id,row) => {
  sql.prepare('INSERT INTO '+table+'(userId,payload) VALUES(?,?) ON CONFLICT(userId) DO UPDATE SET payload=excluded.payload').run(id,JSON.stringify(row));
  return row;
};
const db = {
  user: {findUnique: async () => ({...user,subscription:read('subscriptions',user.id)})},
  $queryRaw: async (_query,id) => id===user.id ? [user] : [],
  $queryRawUnsafe: async (_query,id) => id===user.id ? [user] : [],
  checkoutAttempt: {
    deleteMany: async ({where}) => {
      if (read('attempts',where.userId)?.id === where.id) sql.prepare('DELETE FROM attempts WHERE userId=?').run(where.userId);
    },
    findUnique: async ({where}) => {
      const row = read('attempts',where.userId);
      return row && {...row,createdAt:new Date(row.createdAt)};
    },
    create: async ({data}) => store('attempts',data.userId,{...data,createdAt:new Date()}),
    updateMany: async ({where,data}) => {
      const row=read('attempts',where.userId);
      if (!row || !Object.entries(where).every(([key,value])=>row[key]===value)) return {count:0};
      store('attempts',where.userId,{...row,...data});return {count:1};
    },
  },
  subscription: {
    findUnique: async ({where}) => where.stripeSubscriptionId===subId
      ? {...read('subscriptions',user.id),user:{...user,lang:'en'}} : read('subscriptions',where.userId),
    findMany: async ({where}) => {
      const row=read('subscriptions',user.id);
      return row?.stripeCustomerId===where.stripeCustomerId ? [row] : [];
    },
    upsert: async ({where,create,update}) => {
      const row = read('subscriptions',where.userId);
      return store('subscriptions',where.userId,row ? {...row,...update} : {id:'fixture_sub',...create});
    },
  },
  extensionEvent: { async createMany({ data }) { checkoutEvents.push(...data); } },
};
for(const name of ['subscriptionSyncAttempt','subscriptionDowngradeAttempt','subscriptionCancellationAttempt'])
  db[name]={findUnique:async()=>null,deleteMany:async()=>({count:0})};
let queue = Promise.resolve();
db.$transaction = fn => {
  const operation = queue.then(async () => {
    sql.exec('BEGIN');
    try {const result=await fn(db);sql.exec('COMMIT');return result;} catch (error) {sql.exec('ROLLBACK');throw error;}
  });
  queue = operation.catch(()=>{});
  return operation;
};

const now = Math.floor(Date.now()/1000), customerId='cus_XF2Synthetic123', subId='sub_Fixture123Atomic';
const sessionId='cs_live_Fixture123Atomic', checkoutURL='https://checkout.stripe.com/c/pay/'+sessionId+'#fidSyntheticFragment';
const customer = {id:customerId,object:'customer',address:null,balance:0,created:now,currency:null,default_source:null,
  delinquent:false,description:null,email:user.email,invoice_prefix:'ABCDEF',invoice_settings:{custom_fields:null,default_payment_method:null,footer:null,rendering_options:null},
  livemode:true,metadata:{userId:user.id},name:user.name,phone:null,preferred_locales:[],shipping:null,tax_exempt:'none'};
const priceId=env.STRIPE_PRO_YEARLY_PRICE_ID;
const sub = {id:subId,object:'subscription',customer:customerId,status:'trialing',currency:'usd',cancel_at_period_end:false,
  discount:{id:'di_FounderFixture',object:'discount',coupon:{id:couponId,percent_off:50,duration:'forever'},subscription:subId},
  trial_start:now,trial_end:now+7*86400,metadata:{userId:user.id,plan:'pro',service:'YTubViral.com'},
  items:{object:'list',has_more:false,url:'/v1/subscription_items?subscription='+subId,data:[{
    id:'si_Fixture123Atomic',object:'subscription_item',subscription:subId,quantity:1,current_period_start:now,current_period_end:now+7*86400,
    price:{id:priceId,object:'price',currency:'eur',recurring:{interval:'year',interval_count:1},type:'recurring'},
  }]}};
const signing = 'whsec_local_fixture_only';
const sdk = new Stripe('sk_test_fixture_only', {apiVersion:'2024-06-20',httpClient:Stripe.createFetchHttpClient(() => {
  throw Error('External transport is forbidden in this fixture');
})});
let session, sessions=0, customers=0, navigation;
const stripe = {
  ...founderStripeFixture().stripe,
  webhooks:sdk.webhooks,
  customers:{retrieve:async()=>customer,create:async (params,opts)=>{
    assert.equal(params.metadata.userId,user.id);assert.equal(opts.idempotencyKey,'ytv-checkout-customer:'+user.id);
    customers++; return {...customer};
  }},
  subscriptions:{list:async()=>({data:[sub],has_more:false}),retrieve:async id=>{assert.equal(id,subId);return structuredClone(sub);}},
  checkout:{sessions:{create:async (params,opts)=>{
    sessions++;assert.equal(params.line_items[0].price,priceId);assert.equal(params.currency,'usd');assert.equal(params.locale,'en');
    assert.equal(params.subscription_data.trial_period_days,sessions===1?7:undefined);
    assert.equal(params.payment_method_collection,sessions===1?'if_required':undefined);
    assert.equal(params.subscription_data.trial_settings?.end_behavior.missing_payment_method,sessions===1?'cancel':undefined);
    if(sessions===1) assert.match(params.custom_text.submit.message,/no card required/);
    assert.equal(params.customer,customerId);
    assert.equal(params.discounts[0].coupon,couponId);assert.equal(Object.hasOwn(params,'allow_promotion_codes'),false);
    assert(opts.idempotencyKey.endsWith(params.metadata.checkoutAttemptId));
    session={id:sessionId,object:'checkout.session',status:'open',payment_status:'unpaid',mode:'subscription',
      created:now,expires_at:params.expires_at,url:checkoutURL,customer:customerId,subscription:null,metadata:params.metadata,
      success_url:params.success_url,cancel_url:params.cancel_url,currency:'usd',amount_subtotal:0,amount_total:0,
      client_reference_id:null,livemode:true};
    return structuredClone(session);
  }}},
};
const processMock = {env:{...env,STRIPE_WEBHOOK_SECRET:signing}};
const globals = {process:processMock, crypto:{randomUUID}, Date};
const deps = {'node:crypto':require('node:crypto'),'@/auth':{auth:async()=>({user})},'@/lib/prisma':{prisma:db},'@/lib/stripe':{stripe},
  'next/server':{NextResponse:Response, after: fn => after.push(fn)},'@/lib/pricing':load('lib/pricing.ts')};
deps['@/lib/checkout-session']=load('lib/checkout-session.ts',deps,globals);
const payment=load('app/api/stripe/checkout/route.ts',deps,globals);
const notices = new Set(), mail = [];
db.emailLog = {createMany:async ({data:[{step}]})=>{
  if(notices.has(step)) return {count:0};
  notices.add(step);return {count:1};
}};
deps['@/lib/send-email']={sendDomainEmailOriginal:async input=>{mail.push(input);return 'provider-accepted';}};
deps['@/lib/founder-offer']={FOUNDER_COUPON_ID:couponId};
deps['@/lib/trial-ending']=load('lib/trial-ending.ts',deps,globals);
const webhook=load('app/api/stripe/webhook/route.ts',deps,globals);

async function delivered(type, object, signed=true) {
  const payload = JSON.stringify({id:'evt_'+randomUUID().replaceAll('-',''),object:'event',api_version:'2025-03-31.basil',
    created:now,livemode:true,pending_webhooks:1,request:{id:null,idempotency_key:null},type,data:{object}});
  const header = sdk.webhooks.generateTestHeaderString({payload,secret:signed?signing:'wrong_fixture_secret'});
  return webhook.POST(new Request('https://example.invalid/api/stripe/webhook',{method:'POST',headers:{'stripe-signature':header},body:payload}));
}

(async () => {
  const client=load('lib/hosted-checkout-client.ts',deps,{...globals,fetch:async(url,request)=>{
    assert.equal(url,'/api/stripe/checkout');
    return payment.POST(new Request('https://example.invalid'+url,{...request,headers:{...request.headers,'x-vercel-ip-country':'US'}}));
  }});
  const component = path.join(__dirname,'../../components/PricingCheckout.tsx');
  const compiled = ts.transpileModule(fs.readFileSync(component,'utf8'),{
    fileName:component,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  const entry={exports:{}};
  const jsx=(type,props)=>({type,props});
  vm.runInNewContext(compiled,{
    exports:entry.exports, window:{location:{set href(url){navigation=url;}}},
    require(name){
      if(name==='react') return {useEffect(){},useRef(value){return {current:value};},useState(value){return [value,()=>{}];}};
      if(name==='react/jsx-runtime') return {jsx,jsxs:jsx,Fragment:'fragment'};
      if(name==='@/lib/hosted-checkout-client') return client;
      if(name==='@/lib/i18n') return load('lib/i18n/index.ts');
      throw Error('Unexpected dependency '+name);
    },
  });
  const button = entry.exports.default({plan:'yearly',lang:'en',campaign:'value_moment',moment:'video_batch',children:'Choose annual Pro'}).props.children[0];
  assert.equal(button.type,'button');
  await Promise.all([button.props.onClick(),button.props.onClick()]);
  assert.equal(navigation,checkoutURL);assert.equal(sessions,1);assert.equal(customers,1);
  await Promise.all(after.splice(0).map(fn => fn()));
  assert.equal(checkoutEvents.length,1);
  assert.equal(checkoutEvents[0].action,'funnel:checkout_started:extension:checkout:value_moment:video_batch');
  assert.equal(checkoutEvents[0].id,`funnel:checkout_started:${user.id}:${read('attempts',user.id).key}`);
  assert.equal(read('subscriptions',user.id),null);
  await assert.rejects(client.requestHostedCheckout('yearly','en'),/checkout_unconfirmed/);
  assert.equal(sessions,1);
  const completed = {...session,status:'complete',payment_status:'no_payment_required',url:null,subscription:subId,
    total_details:{amount_discount:0,amount_shipping:0,amount_tax:0}};
  assert.equal((await delivered('checkout.session.completed',completed,false)).status,400);
  assert.equal(read('subscriptions',user.id),null);
  assert.equal((await delivered('checkout.session.completed',completed)).status,200);
  assert.equal(read('subscriptions',user.id).status,'trialing');
  assert(checkoutEvents.some(e=>e.id==='funnel:trial_started:'+subId));
  sub.trial_end=now+3*86400;
  for(let i=0;i<2;i++) assert.equal((await delivered('customer.subscription.trial_will_end',sub)).status,200);
  assert.equal(mail.length,1);
  assert.match(mail[0].html,/trial-card/);
  assert.match(mail[0].html,/49.99/);
  const access = load('lib/plans.ts',deps,globals);
  assert.equal(await access.getUserPlan(user.id),'pro');
  assert.equal(await access.canTryPro(user.id),false);
  const portal=load('app/api/stripe/trial-card/route.ts',deps,globals);
  stripe.billingPortal={sessions:{create:async input=>{
    assert.equal(input.customer,customerId);
    assert.equal(input.flow_data.type,'payment_method_update');
    return {url:'https://billing.stripe.com/p/session/fixture'};
  }}};
  assert.equal((await portal.GET()).headers.get('location'),'https://billing.stripe.com/p/session/fixture');
  // Exercise the real INSERTs on a separate relational fixture (the store above uses JSON).
  const events=new DatabaseSync(':memory:');
  events.exec(`CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE subscriptions("userId" TEXT,"stripeSubscriptionId" TEXT,"stripeCustomerId" TEXT,plan TEXT);
    CREATE TABLE checkout_attempts("userId" TEXT,"stripeSessionId" TEXT,"stripeCustomerId" TEXT);
    CREATE TABLE extension_events(id TEXT PRIMARY KEY,"userId" TEXT,action TEXT,"createdAt" TEXT);`);
  events.prepare('INSERT INTO users VALUES(?)').run(user.id);
  events.prepare('INSERT INTO subscriptions VALUES(?,?,?,?)').run(user.id,subId,customerId,'pro');
  const start=checkoutEvents.find(e=>e.id==='funnel:trial_started:'+subId);
  events.prepare('INSERT INTO extension_events VALUES(?,?,?,?)').run(start.id,user.id,start.action,start.createdAt.toISOString());
  db.$executeRawUnsafe=async (query,...args)=>{
    const values=Object.fromEntries(args.map((arg,i)=>['$'+(i+1),arg instanceof Date?arg.toISOString():arg]));
    events.prepare(query).run(values);
  };
  const invoice={id:'in_fixture',object:'invoice',customer:customerId,subscription:subId,status:'paid',paid:true,amount_paid:0};
  const conversions=()=>events.prepare("SELECT count(*) n FROM extension_events WHERE action LIKE 'funnel:trial_converted:%'").get().n;
  assert.equal((await delivered('invoice.payment_succeeded',invoice)).status,200);
  assert.equal(conversions(),0);
  if (!process.argv.includes('--expire-without-card')) {
    sub.status='active';
    assert.equal((await delivered('customer.subscription.updated',sub)).status,200);
    for(const id of ['in_first','in_first','in_renewal']){
      assert.equal((await delivered('invoice.payment_succeeded',{...invoice,id,amount_paid:4999})).status,200);
    }
    assert.equal(conversions(),1);
    const activated = read('subscriptions',user.id);
    assert.equal(activated.status,'active');
    assert.equal(activated.plan,'pro');
    assert.equal(activated.stripeSubscriptionId,subId);
  }
  events.close();
  deps['@/lib/subscription-sync']={};
  const status=load('app/api/stripe/sync/route.ts',deps,globals);
  assert.deepEqual(await (await status.GET()).json(),{plan:'pro'});
  await assert.rejects(client.requestHostedCheckout('yearly','en'),/already_subscribed/);
  assert.equal(sessions,1);
  const old = structuredClone(sub);
  sub.status='canceled';sub.ended_at=now;sub.canceled_at=now;
  assert.equal((await delivered('customer.subscription.deleted',sub)).status,200);
  assert.equal((await delivered('customer.subscription.updated',old)).status,200);
  assert.equal(read('subscriptions',user.id).status,'canceled');
  assert.equal(read('attempts',user.id),null);
  assert.equal(await access.canTryPro(user.id),false);
  assert.equal((await portal.GET()).headers.get('location'),'/pricing');
  assert.deepEqual(await (await status.GET()).json(),{plan:'free'});
  await client.requestHostedCheckout('yearly','en');
  assert.equal(sessions,2);
  const next=read('attempts',user.id);
  assert.equal((await delivered('customer.subscription.deleted',sub)).status,200);
  assert.equal(read('attempts',user.id).id,next.id);
  console.log('PASS: signed checkout, trial, reminder, cancellation and repeat checkout',old.status);
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>sql.close());
