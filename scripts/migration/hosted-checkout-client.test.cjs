'use strict';
const assert = require('node:assert/strict');
const { load } = require('./route-harness.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const url = 'https://checkout.stripe.com/c/pay/cs_live_Synthetic123#fixture';
const key = 'f3adde9e-69ae-404a-86ab-b52446fc835c';
let status = 200, returnedURL = url, expectedPlan = 'yearly', navigation;
const toasts = [];
const client = load('lib/hosted-checkout-client.ts', {}, {
  crypto: { randomUUID: () => key },
  fetch: async (path, request) => {
    assert.equal(path, '/api/stripe/checkout');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers['Idempotency-Key'], key);
    assert.deepEqual(JSON.parse(request.body), { plan: expectedPlan, lang: 'en' });
    return Response.json({ plan: expectedPlan, lang: 'en', key, mode: 'stripe', url: returnedURL }, { status });
  },
});
(async () => {
  assert.equal(await client.requestHostedCheckout('yearly','en'), url);
  returnedURL = 'https://example.invalid/checkout';
  await assert.rejects(client.requestHostedCheckout('yearly','en'), /checkout_unconfirmed/);
  status = 409;
  await assert.rejects(client.requestHostedCheckout('yearly','en'), error => /plan activo/.test(client.hostedCheckoutError(error,'es')));
  status = 503;
  await assert.rejects(client.requestHostedCheckout('yearly','en'), error => /try again/.test(client.hostedCheckoutError(error,'en')));
  // Render the actual modal and dispatch its purchase button.
  const source = path.join(__dirname,'../../components/LimitReachedModal.tsx');
  const code = ts.transpileModule(fs.readFileSync(source,'utf8'),{
    fileName:source, compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  const entry = {exports:{}};
  const jsx=(type,props)=>({type,props});
  vm.runInNewContext(code,{
    exports:entry.exports,window:{location:{set href(value){navigation=value;}}},
    require(name){
      if(name==='react') return {useState:value=>[value,()=>{}],useRef:current=>({current}),useEffect(){}};
      if(name==='react/jsx-runtime') return {jsx,jsxs:jsx,Fragment:'fragment'};
      if(name==='@/components/Toaster') return {toast:(...args)=>toasts.push(args)};
      if(name==='@/components/LangProvider') return {useLocale:()=> 'es'};
      if(name==='@/lib/i18n') return load('lib/i18n/index.ts');
      if(name==='@/components/icons') return new Proxy({},{get:(_,name)=>name});
      if(name==='@/components/CurrencyProvider') return {useCurrency:()=> 'eur'};
      if(name==='@/lib/pricing') return load('lib/pricing.ts');
      if(name==='@/lib/hosted-checkout-client') return client;
      if(name==='@/lib/payments') return {PAYMENTS_OPEN:true};
      if(name==='@/lib/monetization-funnel-client') return {trackWebUpgrade(){}};
      if(name==='@/lib/use-founder-offer') return {useFounderOffer:()=>false};
      throw Error('Unexpected dependency '+name);
    },
  });
  const button = node => {
    if(Array.isArray(node)) return node.map(button).find(Boolean);
    if(node?.type==='button' && node.props.onClick?.name==='handleUpgrade') return node;
    return node?.props && button(node.props.children);
  };
  expectedPlan='monthly';
  returnedURL=url;
  status=200;
  const purchase = button(entry.exports.default({lang:'en',onClose(){}}));
  await purchase.props.onClick();
  assert.equal(navigation,url);
  status=503;
  navigation=undefined;
  await purchase.props.onClick();
  assert.equal(navigation,undefined);
  assert.match(toasts[0][0],/Could not open Stripe Checkout/);
  assert.equal(toasts[0][1],'error');
  console.log('PASS: quota modal purchase sends the selected plan, language and key, navigates to Stripe and shows a localized error');
})().catch(error => { console.error(error); process.exitCode = 1; });
