'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { load } = require('./route-harness.cjs');
const policy = require('../../lib/ai/benchmark-policy.cjs');
const release = require('../../lib/ai/ytubviral-native-release.json');
const { harness, reply, flush } = require('./configuration-panel.test.cjs');
const { fixture } = require('./web-provider-switch-fixture.cjs');
const recommendation = load('lib/ai/profitability-recommendation.ts', { './benchmark-policy.cjs': policy });
const { historicalCost, readProposal, proposalURL, recommendProfitability, recommendationThresholds } = recommendation;

const task = 'public.seo-tip';
const config = release.configuration;
const active = config.profiles[config.activeProfile][task];
const alternative = policy.judgeFor(task, active);
const highModel = policy.candidatesFor(task).find(option => option.providerId === alternative.providerId && option.model !== alternative.model);
const checks = { complete: true, json: true, fields: true, length: true, language: true };
const started = '2026-11-11T00:00:00+01:00';
const through = new Date(Date.parse(started) + 10 * 86400000).toISOString();
const now = Date.parse(through);
const costReport = {
  version: 1, projection_days: 30, since: started, through,
  tasks: [{ task, scope: 'web', currency: 'USD', monthly_calls: 3000, dispatched_calls: 1000, settled_micros: 5000000 }],
  models: [{ task, scope: 'web', currency: 'USD', provider: active.providerId, model: active.model,
    dispatched_calls: 1000, priced_calls: 1000, settled_micros: 5000000, avg_settled_micros: 5000 }],
};
const row = (costMicros, extra = {}) => ({ fixture: 'synthetic', costMicros, estimated: false, inputTokens: 10, outputTokens: 10,
  checks, score: 100, ...extra });
const report = (rows = [row(80)]) => ({ task, active, revision: config.revision, confirmedCostMicros: 200,
  stopReason: null, results: [{ selection: active, cases: [row(100)] },
    ...rows.map((entry, index) => ({ selection: index ? highModel : alternative, cases: [entry] }))] });
const history = historicalCost(costReport, task, active, now);
const thresholds = recommendationThresholds({});

test('settled unit cost times 30-day volume, calibrated saving and inclusive thresholds', () => {
  assert.equal(history.monthlyMicros, 15000000);
  assert.equal(recommendProfitability(report(), history, thresholds).best.verdict, 'recommend');
  assert.equal(recommendProfitability(report(), history, thresholds).best.monthlySavingsMicros, 3000000);
  assert.equal(recommendProfitability(report([row(81)]), history, thresholds).best.verdict, 'insufficient-savings');
  assert.equal(recommendProfitability(report([row(80, { score: 99 })]), history, thresholds).best.verdict, 'judge-regression');
  assert.equal(recommendProfitability(report([row(81, { score: 99 })]), history,
    recommendationThresholds({ minSavings: '19', judgeTolerance: '1' })).best.verdict, 'recommend');
  assert.throws(() => recommendationThresholds({ minSavings: '-1' }));
});
test('same-provider comparisons require the identical external judge on both sides', () => {
  const selection = { providerId: active.providerId, model: 'claude-haiku-5-5' };
  const sample = report();
  sample.results[1].selection = selection;
  assert.equal(recommendProfitability(sample, history, thresholds).best.verdict, 'insufficient-evidence');
  sample.results[0].cases[0].judge = { selection: alternative };
  sample.results[1].cases[0].judge = { selection: highModel };
  assert.equal(recommendProfitability(sample, history, thresholds).best.verdict, 'insufficient-evidence');
  sample.results[1].cases[0].judge = { selection: alternative };
  assert.equal(recommendProfitability(sample, history, thresholds).best.verdict, 'recommend');
});
test('objective regression cannot win and unknown history, pricing or judge abstains', () => {
  const cheaperBad = row(10, { score: null, checks: { ...checks, language: false } });
  const result = recommendProfitability(report([cheaperBad, row(80)]), history, thresholds);
  assert.equal(result.best.selection.model, highModel.model);
  assert.equal(result.comparisons[1].verdict, 'objective-regression');
  assert.equal(recommendProfitability(report([row(80, { score: null })]), history, thresholds).best.verdict, 'insufficient-evidence');
  assert.equal(recommendProfitability(report([row(80, { estimated: true })]), history, thresholds).best.verdict, 'insufficient-evidence');
  assert.equal(recommendProfitability(report(), null, thresholds).best.verdict, 'insufficient-evidence');
  assert.equal(historicalCost(costReport, task, alternative, now), null);
  assert.equal(historicalCost(costReport, task, active, now + 15 * 86400000), null);
});
test('proposal validates the exact catalog model and includes only advisory parameters', () => {
  const parsed = readProposal({ task, provider: highModel.providerId, model: highModel.model, revision: config.revision });
  const link = new URL(proposalURL(new URL('https://fixture.invalid'), parsed));
  assert.equal(link.pathname, '/admin/ai-configuration');
  assert.deepEqual([...link.searchParams.keys()], ['task', 'provider', 'model', 'revision']);
  assert.equal(link.searchParams.get('model'), highModel.model);
  assert.equal(readProposal({ task, provider: highModel.providerId, model: 'not-declared', revision: config.revision }), undefined);
});
test('panel preselects exact model, sends existing preview, then explicitly activates', async () => {
  const f = fixture();
  const proposal = { task, ...highModel, revision: f.state.current.revision };
  const h = harness({ proposal });
  h.state.send = async r => {
    if (!r.body) return reply(await f.service.panelState());
    if (r.body.action === 'preview') return reply(await f.service.preview(r.body.configuration, { reason: r.body.reason }));
    if (r.body.action === 'activate') return reply(await f.service.activate(r.body.previewId));
    assert.fail('Unexpected provider command');
  };
  await h.ready();
  assert.match(h.text(), /Modelo propuesto/);
  assert.equal(h.requests.length, 1);
  h.change('textarea', 'Synthetic recommendation review');
  await h.click('Revisar cambio');
  await flush();
  assert.equal(f.state.events.length, 0);
  assert.equal(h.requests.at(-1).body.configuration.exceptions.find(ex => ex.id === task).selection.model, highModel.model);
  await h.click('Activar este perfil');
  assert.equal(f.state.events.length, 1);
  assert.equal(f.state.current.exceptions.find(ex => ex.id === task).selection.model, highModel.model);
  h.unmount();
});

function route({ enabled = true, admin = true, owner = 'owner@fixture.invalid', stale = false } = {}) {
  const calls = [];
  let reads = 0;
  const handler = load('app/api/admin/ai-profitability/route.ts', {
    '@/lib/auth-guards': { requireAdmin: async () => admin ? { ok: true, email: 'admin@fixture.invalid' } : { ok: false, response: new Response(null, { status: 403 }) } },
    '@/lib/ai/configuration-runtime': { getConfigurationService: () => ({ current: async () => stale && ++reads > 1 ? { ...config, revision: 'moved' } : config }) },
    '@/lib/ai/operational-readiness': { waitForOperationalWebRuntime: async () => {} },
    '@/lib/ai/task-runtime': { getMessagesTask: async () => assert.fail('Unsimulated provider call') },
    '@/lib/ai/benchmark-policy.cjs': policy,
    '@/lib/ai/profitability-benchmark': { runProfitabilityBenchmark: async input => {
      calls.push(input); return report();
    } },
    '@/lib/ai/profitability-recommendation': {
      ...recommendation,
      historicalCost: (evidence, selectedTask, model) => historicalCost(evidence, selectedTask, model, now),
    },
    '@/lib/send-email': {
      prepareDomainEmailOriginal(input, guard) { calls.push(input); return { guard }; },
      async dispatchDomainEmailOriginal(original) { original.guard(); return 'provider-accepted'; },
    },
  }, { process: { env: { AI_PROFITABILITY_MANUAL_ENABLED: String(enabled), AUTH_URL: 'https://fixture.invalid', OWNER_EMAIL: owner } }, AbortSignal,
    Date: class extends Date { static now() { return now; } } });
  const invoke = (origin = 'https://fixture.invalid', changes = {}) => handler.POST(new Request('https://fixture.invalid/api/admin/ai-profitability', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ task, selections: [alternative], judge: true, history: costReport, to: 'ignored@fixture.invalid', ...changes }),
  }));
  return { calls, invoke };
}
test('manual route is off by default, denies foreign origin, missing admin and unapproved candidate', async () => {
  for (const [instance, origin, changes, status] of [
    [route({ enabled: false }), undefined, undefined, 404], [route(), 'https://foreign.invalid', undefined, 403],
    [route({ admin: false }), undefined, undefined, 403],
    [route(), undefined, { selections: [{ ...alternative, model: 'unknown' }] }, 400],
  ]) {
    assert.equal((await instance.invoke(origin, changes)).status, status);
    assert.equal(instance.calls.length, 0);
  }
});
test('summary goes solely to configured owner and stale head withholds link and mail', async () => {
  const h = route();
  const body = await (await h.invoke()).json();
  assert.equal(body.email, 'sent');
  assert.equal(body.emailReason, null);
  assert.equal(h.calls[1].to, 'owner@fixture.invalid');
  assert.equal(h.calls[1].isTransactional, true);
  assert.match(h.calls[1].text, /Ahorro mensual/);
  assert.equal(new URL(body.proposal).searchParams.get('model'), alternative.model);
  const stale = route({ stale: true });
  const staleBody = await (await stale.invoke()).json();
  assert.equal(staleBody.proposal, null);
  assert.equal(staleBody.emailReason, 'configuration-changed');
  assert.equal(stale.calls.length, 1);
  const mailMissing = route({ owner: '' });
  const missing = await (await mailMissing.invoke()).json();
  assert.equal(missing.email, 'error');
  assert.equal(missing.emailReason, 'missing-owner');
  assert.equal(mailMissing.calls.length, 1);
});
