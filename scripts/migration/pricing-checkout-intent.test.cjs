'use strict';
const assert = require('node:assert/strict');
const {load} = require('./route-harness.cjs');
const state = new Map(), tab = new Map();
const storage = values => ({getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)});
let now = 0;
const clock = class extends Date {static now(){return now;}};
const flags = {localStorage:storage(state),sessionStorage:storage(tab),Date:clock};
const intent = load('lib/signup-checkout-intent.ts',{},flags);
const contract = load('lib/checkout-contract.ts');
for(const plan of ['monthly','yearly','business_monthly','business_yearly']){
  assert.equal(contract.signupForPlan(plan,'en'),'/signup?plan='+plan+'&lang=en');
  intent.rememberSignupCheckout(plan,'en','NewUser@example.invalid');
  tab.clear(); // Verification/login in a different tab.
  assert.equal(intent.takeSignupCheckout('another@example.invalid'),null);
  assert.equal(intent.takeSignupCheckout('newuser@example.invalid'),'/pricing?checkout='+plan+'&lang=en');
  assert.equal(intent.takeSignupCheckout('newuser@example.invalid'),null);
}
intent.rememberSignupCheckout('business_yearly','es'); // OAuth in the same tab.
assert.equal(intent.takeSignupCheckout('oauth@example.invalid'),'/pricing?checkout=business_yearly&lang=es');
intent.rememberSignupCheckout('monthly','es','newuser@example.invalid');
now+=24*60*60_000;
assert.equal(intent.takeSignupCheckout('newuser@example.invalid'),null);
for(const value of ['free','https://example.invalid','/api/stripe/checkout',null,['monthly']])
  assert.equal(contract.parseCheckoutPlan(value),null);
console.log('PASS: signup preserves the exact plan through verification and isolates other accounts');
