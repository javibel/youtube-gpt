'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { load } = require('./route-harness.cjs');
const policy = require('../../lib/ai/benchmark-policy.cjs');
const responseContract = load('lib/ai/profitability-response.ts');
const { profitabilityContractHeader, profitabilityContractVersion, readProfitabilityResponse } = responseContract;

const task = 'public.seo-tip';
const [active] = policy.candidatesFor(task);
const origin = 'https://fixtures.invalid';
const panelFile = require('node:path').resolve(__dirname, '../../app/admin/ai-configuration/profitability-panel.tsx');
const panel = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(panelFile, 'utf8') +
  '\nexport { profitabilityEmailMessage };', { fileName: panelFile, compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
} }).outputText, { exports: panel.exports, require(id) {
  if (id === '@/lib/ai/profitability-response') return responseContract;
  assert(['react', 'react/jsx-runtime'].includes(id));
  return require(id);
} });

function harness({ owner = 'owner@example.invalid', transport = 'synthetic-only', fetch, signalOverride = AbortSignal } = {}) {
  const calls = [];
  let benchmarkCalls = 0;
  const env = { AUTH_URL: origin, OWNER_EMAIL: owner, RESEND_API_KEY: transport, AI_PROFITABILITY_MANUAL_ENABLED: 'true' };
  const mail = load('lib/send-email.ts', {}, { process: { env }, fetch: async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    calls.push(JSON.parse(init.body));
    return fetch();
  } });
  const { POST } = load('app/api/admin/ai-profitability/route.ts', {
    '@/lib/auth-guards': { requireAdmin: async () => ({ ok: true }) },
    '@/lib/ai/configuration-runtime': { getConfigurationService: () => ({ current: async () => ({ revision: 'fixture' }) }) },
    '@/lib/ai/operational-readiness': { waitForOperationalWebRuntime: async () => {} },
    '@/lib/ai/task-runtime': { getMessagesTask: () => assert.fail('Unexpected AI') },
    '@/lib/ai/benchmark-policy.cjs': policy,
    '@/lib/ai/profitability-response': responseContract,
    '@/lib/ai/profitability-benchmark': { runProfitabilityBenchmark: async () => {
      benchmarkCalls++;
      return { confirmedCostMicros: 10 };
    } },
    '@/lib/ai/profitability-recommendation': {
      currentModel: () => active, historicalCost: () => null,
      recommendProfitability: () => ({ current: active, comparisons: [] }), recommendationThresholds: () => ({}),
    },
    '@/lib/send-email': mail,
  }, { process: { env }, AbortSignal: signalOverride });
  const post = (additionalHeaders = {}) => POST(new Request(origin + '/api/admin/ai-profitability', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...additionalHeaders },
    body: JSON.stringify({ task, selections: [policy.judgeFor(task, active)], judge: true }),
  }));
  const run = async () => {
    const response = await post({ [profitabilityContractHeader]: profitabilityContractVersion });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(readProfitabilityResponse(data), data);
    return { data, message: panel.exports.profitabilityEmailMessage(data.email, data.emailReason) };
  };
  return { calls, post, run, get benchmarkCalls() { return benchmarkCalls; } };
}

test('admin route waits for the email ACK and confirms the domain sender in the simulated request', async () => {
  const response = Promise.withResolvers();
  const issued = Promise.withResolvers();
  const h = harness({ fetch() { issued.resolve(); return response.promise; } });
  let finished = false;
  const report = h.run().then(value => { finished = true; return value; });
  await issued.promise;
  assert.equal(finished, false);
  assert.equal(h.calls[0].from, 'YTubViral <hello@ytubviral.com>');
  assert.equal(h.calls[0].reply_to, 'hello@ytubviral.com');
  response.resolve(Response.json({ id: 'synthetic-acceptance' }));
  const { data, message } = await report;
  assert.equal(data.email, 'sent');
  assert.match(message, /Correo enviado/);
  assert.equal(h.calls.length, 1);
});

test('a panel opened before the deployment receives a reload message before benchmark or email', async () => {
  const h = harness({ fetch: () => assert.fail('Unexpected email') });
  for (const headers of [{}, { [profitabilityContractHeader]: '1' }]) {
    const response = await h.post(headers);
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /incompatibles.*Recarga/);
  }
  assert.equal(h.benchmarkCalls, 0);
  assert.equal(h.calls.length, 0);
});

test('the new client distinguishes legacy or malformed email receipts from a real send failure', async () => {
  const { data } = await harness({ fetch: () => Response.json({ id: 'synthetic-acceptance' }) }).run();
  for (const incompatible of [
    { ...data, contractVersion: undefined, email: 'provider-accepted', emailReason: undefined },
    { ...data, contractVersion: undefined },
    { ...data, email: 'pending' },
    { ...data, email: 'error', emailReason: null },
    { ...data, emailReason: 'unconfirmed' },
  ]) {
    assert.throws(() => readProfitabilityResponse(incompatible), /incompatibles.*Recarga.*antes de volver/);
  }
});

for (const [options, reason, message] of [
  [{ owner: '' }, 'missing-owner', /destinatario/],
  [{ owner: 'invalid' }, 'invalid-message', /no es válido/],
  [{ transport: '' }, 'missing-mail-configuration', /carece de configuración/],
  [{ fetch: () => Response.json({ details: 'Do not reveal' }, { status: 403 }) }, 'http-403', /HTTP 403/],
  [{ fetch: () => Response.json({}) }, 'invalid-receipt', /confirmación inválida/],
  [{ fetch: () => { throw Error('Do not reveal'); } }, 'transport', /conexión/],
]) test('email error reports ' + reason + ' without swallowing the benchmark', async () => {
  const { data, message: ui } = await harness(options).run();
  assert.equal(data.benchmark.confirmedCostMicros, 10);
  assert.equal(data.email, 'error');
  assert.equal(data.emailReason, reason);
  assert.match(ui, /^Error de correo/);
  assert.match(ui, message);
  assert.doesNotMatch(JSON.stringify(data), /Do not reveal/);
});

test('loss of the HTTP wait is an explicit confirmation error and never resends', async () => {
  const timer = new AbortController();
  const issued = Promise.withResolvers();
  const response = Promise.withResolvers();
  const h = harness({
    fetch() { issued.resolve(); return response.promise; },
    signalOverride: { any: AbortSignal.any, timeout: ms => ms === 15000 ? timer.signal : AbortSignal.timeout(ms) },
  });
  const pending = h.run();
  await issued.promise;
  timer.abort();
  const { data, message } = await pending;
  assert.equal(data.emailReason, 'receipt-timeout');
  assert.match(message, /dentro del plazo/);
  response.resolve(Response.json({ id: 'late' }));
  assert.equal(h.calls.length, 1);
});
