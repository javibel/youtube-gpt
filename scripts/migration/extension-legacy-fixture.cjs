'use strict';
const assert = require('node:assert/strict');
const {load} = require('./route-harness.cjs');

// Mock the dynamic module explicitly; legacy SQL, auth and HTTP never run.
function loadExtensionRoute(relative, mocks, globals) {
  const slug = relative.match(/^app\/api\/extension\/(.+)\/route\.ts$/)?.[1];
  assert(slug);
  const calls = [], response = Response.json({legacy: slug}, {status: 202});
  const legacy = Object.fromEntries(['GET', 'POST'].map(method => [method, request => {
    calls.push({method, request});
    return response;
  }]));
  const route = load(relative, {...mocks, ['@/lib/extension-legacy/' + slug]: legacy}, globals);
  route.legacy = {calls, response};
  return route;
}
async function assertLegacyDelegation(h, method) {
  const request = typeof h.request === 'function' ? h.request() : h.request.clone();
  request.headers.delete('idempotency-key');
  request.headers.delete('x-ytv-read-ref');
  const before = [...h.events];
  const response = await h.route[method](request);
  assert.equal(response, h.route.legacy.response);
  assert.equal(h.route.legacy.calls.length, 1);
  assert.equal(h.route.legacy.calls[0].method, method);
  assert.equal(h.route.legacy.calls[0].request, request);
  assert.equal(request.bodyUsed, false);
  assert.deepEqual(h.events, before);
}
async function assertNativeHeaderValidation(h, method, required) {
  const other = required === 'idempotency-key' ? 'x-ytv-read-ref' : 'idempotency-key';
  for (const headers of [{[required]: ''}, {[required]: 'invalid'}, {[other]: 'native-marker'}, {[required]: '', [other]: 'native-marker'}]) {
    const request = typeof h.request === 'function' ? h.request() : h.request.clone();
    request.headers.delete('idempotency-key');
    request.headers.delete('x-ytv-read-ref');
    for (const [key, value] of Object.entries(headers)) request.headers.set(key, value);
    const before = [...h.events];
    const response = await h.route[method](request);
    assert.equal(response.status, 400, JSON.stringify(headers));
    assert.equal(h.route.legacy.calls.length, 0);
    assert.deepEqual(h.events, before);
  }
}
module.exports = {loadExtensionRoute, assertLegacyDelegation, assertNativeHeaderValidation};
