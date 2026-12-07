'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { load } = require('./route-harness.cjs');
const { fixture } = require('./provider-isolation-fixture.cjs');
const { createSharedRuntimeBootstrap } = require('../../lib/ai/shared-runtime-bootstrap.cjs');
const policy = require('../../lib/ai/benchmark-policy.cjs');
const { ContractError } = require('../../contracts/ai/v1/core.cjs');
const { normalize: normalizeAnthropic, toMessage } = require('../../lib/ai/adapters/anthropic.cjs');
const { withModelOutputTokens } = require('../../lib/ai/adapters/anthropic-5-5.cjs');
const { normalize: normalizeOpenAI } = require('../../lib/ai/adapters/openai.cjs');
const { createOpenAIPricing } = require('../../lib/ai/adapters/openai-pricing.cjs');
const output = require('../../lib/ai/public-seo-output.cjs');
const audit = load('lib/audit-contract.ts', { '@/lib/retention-contract': load('lib/retention-contract.ts') });
const { runProfitabilityBenchmark } = load('lib/ai/profitability-benchmark.ts', {
  './benchmark-policy.cjs': policy, './benchmark-fixtures': load('lib/ai/benchmark-fixtures.ts', { './public-seo-output.cjs': output }),
  './public-seo-output.cjs': output, '@/lib/audit-contract': audit, '@/contracts/ai/v1/core.cjs': require('../../contracts/ai/v1/core.cjs'),
});
const task = 'public.seo-tip';
const [active] = policy.candidatesFor(task);
const candidate = policy.judgeFor(task, active);
const revision = 'synthetic-revision';
const signal = new AbortController().signal;
const origin = new URL('https://fixtures.invalid');
const good = { es: 'Añade la técnica al título para que se entienda.', en: 'Add the method to the title for a clearer description.' };

function fake({ judge = false, change } = {}) {
  const calls = [];
  const getTask = async identity => ({ async create(params) {
    calls.push({ identity, params });
    const kind = identity.instructionsVersion;
    if (kind === 'profitability-rubric-v1') {
      assert(judge);
      assert(params.max_tokens <= 200);
      const { answers } = JSON.parse(params.messages[0].content.split('\n')[1]);
      const scores = {};
      for (const [label, answer] of Object.entries(answers)) {
        const points = /viral|millions/.test(answer?.en) ? 0 : 4;
        scores[label] = { grounding: points, actionability: points, taskFit: points };
      }
      return receipt(identity, scores, 10);
    }
    const value = change?.(identity, calls.length);
    return value ?? receipt(identity, good, identity.benchmark.providerId === active.providerId ? 100 : 80);
  } });
  return { calls, getTask };
}
function receipt(identity, data, cost, changes = {}) {
  return { accounting: { state: 'settled', replay: false }, execution: {
    ...identity.benchmark, configRevision: revision, data, text: JSON.stringify(data), status: 'completed',
    usage: { currency: 'USD', costMicros: cost, priceVersion: 'synthetic', estimated: false,
      inputTokens: 10, outputTokens: 20, cacheReadTokens: 1, cacheWriteTokens: 2 },
    ...changes,
  } };
}
const bench = (mock, withJudge = false) => runProfitabilityBenchmark({ task, selections: [candidate], active, revision,
  withJudge, origin, signal, getTask: mock.getTask });

test('fixed paired fixtures, token normalization and blind cross-provider judge', async () => {
  const mock = fake({ judge: true });
  const result = await bench(mock, true);
  assert.equal(mock.calls.length, 8);
  assert.equal(result.confirmedCostMicros, 400);
  const [first, second] = result.results;
  assert.equal(first.cases[0].inputTokens, 13);
  assert.equal(first.cases[0].score, 100);
  assert.equal(first.cases[0].judge.selection.providerId, candidate.providerId);
  assert.equal(second.cases[0].judge.selection.providerId, active.providerId);
  assert(Object.values(second.cases[1].checks).every(Boolean));
  assert.equal(mock.calls[0].params.messages[0].content, mock.calls[4].params.messages[0].content);
  assert.equal(mock.calls[1].identity.benchmark.remainingMicros, 499900);
});
test('each 5.5 candidate is eligible and Claude vs Claude shares a blind OpenAI judge', async () => {
  const ids = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];
  for (const benchmarkTask of policy.benchmarkTasks) for (const model of ids) {
    assert(policy.candidatesFor(benchmarkTask).some(option => option.providerId === 'anthropic' && option.model === model));
  }
  const mock = fake({ judge: true });
  const choices = ids.map(model => ({ providerId: 'anthropic', model }));
  const result = await runProfitabilityBenchmark({ task, selections: choices, active, revision,
    withJudge: true, origin, signal, getTask: mock.getTask });
  assert.equal(result.results.length, 4);
  assert(result.results.every(group => group.cases.every(row => policy.sameModel(row.judge.selection, candidate))));
  const grading = mock.calls.filter(call => call.identity.instructionsVersion === 'profitability-rubric-v1');
  assert.equal(grading.length, 8);
  for (let index = 0; index < grading.length; index += 2) {
    const prompts = grading.slice(index, index + 2).map(call => call.params.messages[0].content);
    assert.equal(prompts[0], grading[0].params.messages[0].content);
    assert.equal(prompts[1], grading[1].params.messages[0].content);
    assert(prompts.every(prompt => !/claude|openai|baseline|candidate/i.test(prompt)));
  }
});
test('uncertain, replayed and above-cap settlements stop further candidates before dispatch', async () => {
  for (const change of [
    () => ({ accounting: { state: 'uncertain' } }),
    identity => ({ ...receipt(identity, good, 50), accounting: { state: 'settled', replay: true } }),
    identity => receipt(identity, good, 500001),
  ]) {
    const mock = fake({ change });
    const result = await bench(mock);
    assert.equal(result.stopReason, 'settlement-unconfirmed');
    assert.equal(mock.calls.length, 1);
    assert.equal(result.results[1].cases[0].status, 'not-run');
  }
});
test('valid JSON, language, length, fields and truncation are independent checks', async () => {
  const mock = fake({ change: (identity, index) => {
    if (index === 1) return receipt(identity, { es: good.en, en: good.en }, 50, { text: '\n   '+'```'+'json\n' + JSON.stringify({ es: good.en, en: good.en }) + '\n'+'```'+'\n' });
    if (index === 2) return receipt(identity, good, 50, { status: 'incomplete', text: '{"es":' });
    if (index === 3) return receipt(identity, { es: good.es.repeat(9), en: good.en }, 50);
    return receipt(identity, { es: good.es }, 50);
  } });
  const result = await bench(mock);
  assert.equal(result.results[0].cases[0].checks.json, true);
  assert.equal(result.results[0].cases[0].checks.fields, true);
  assert.equal(result.results[0].cases[0].checks.language, false);
  assert.equal(result.results[0].cases[1].checks.complete, false);
  assert.equal(result.results[0].cases[1].checks.json, false);
  assert.equal(result.results[1].cases[0].checks.length, true);
  assert.equal(result.results[1].cases[1].checks.fields, false);
});
test('real shared factory/store/runner admits a different model into monthly SQL-shaped storage with dispatch and no revision write', async () => {
  const previous = process.env.AI_PROFITABILITY_MANUAL_ENABLED;
  const h = fixture({ switched: false, failure: null });
  const reader = h.options.readerDatabase;
  reader.transactionOriginal = work => ({ settled: Promise.resolve(), result: work({ query: async sql => {
    if (sql.includes('WHERE r.run_id=$1 OR r.request_id=$2')) return [];
    assert.match(sql, /daily_encumbered_micros/);
    return [{ ...h.state.budget, native_month: '2026-12', daily_encumbered_micros: 0 }];
  } }) });
  const prepared = await createSharedRuntimeBootstrap(h.options).prepare();
  const identity = { taskType: task, serviceId: policy.benchmarkService, language: 'es', instructionsVersion: 'synthetic-v1',
    outputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } }, additionalProperties: false },
    benchmark: { ...candidate, revision: h.state.head.revision, remainingMicros: 500000 } };
  const params = { max_tokens: 20, messages: [{ role: 'user', content: 'Synthetic no-network example' }] };
  try {
    delete process.env.AI_PROFITABILITY_MANUAL_ENABLED;
    await assert.rejects(async () => prepared.factory(identity), { code: 'permissions' });
    process.env.AI_PROFITABILITY_MANUAL_ENABLED = 'true';
    await assert.rejects(async () => prepared.factory({ ...identity, benchmark: { ...identity.benchmark, remainingMicros: 500001 } }), { code: 'permissions' });
    const capped = await prepared.factory({ ...identity, benchmark: { ...identity.benchmark, remainingMicros: 9 } });
    await assert.rejects(capped.create(params), { code: 'quota' });
    const stale = await prepared.factory({ ...identity, benchmark: { ...identity.benchmark, revision } });
    await assert.rejects(stale.create(params), { code: 'configuration' });
    assert.equal(h.state.reserveCalls, 0);
    const facade = await prepared.factory(identity);
    const value = await facade.create(params);
    assert.equal(value.execution.providerId, candidate.providerId);
    assert.equal(value.accounting.state, 'settled');
    assert.equal(h.state.head.revision, identity.benchmark.revision);
    assert.equal(h.state.events.length, 0);
    assert.equal(h.state.reserveCalls, 1);
    assert.equal(h.state.budget.settled_micros, 1);
    assert.match([...h.state.runs.values()][0].dispatch_digest, /^[a-f0-9]{64}$/);
    assert.equal([...h.state.runs.values()][0].snapshot.exception.authorizedBy, policy.benchmarkService);
    assert.deepEqual(h.state.dispatches, [candidate.providerId]);
  } finally {
    if (previous === undefined) delete process.env.AI_PROFITABILITY_MANUAL_ENABLED;
    else process.env.AI_PROFITABILITY_MANUAL_ENABLED = previous;
  }
});
test('declared vision quote over 0.50 USD fails before transport and out-of-catalog models fail', () => {
  const task = 'public.thumbnail-review';
  const heavy = policy.candidatesFor(task).find(option => option.providerId !== active.providerId && option.model !== candidate.model);
  const { preflight } = createOpenAIPricing();
  const payload = { model: heavy.model, max_output_tokens: 512, service_tier: 'default', prompt_cache_options: { ttl: '30m' },
    input: [{ content: [{ type: 'input_image' }] }] };
  assert.throws(() => preflight({ payload, request: { budget: { currency: 'USD', maxCostMicros: 500000 },
    toolPolicy: { maxCalls: 0, allowed: [] } }, snapshot: heavy }), { code: 'quota' });
  assert.throws(() => policy.benchmarkVariant(task, { providerId: heavy.providerId, model: 'not-in-release', revision, remainingMicros: 100 }),
    error => error instanceof ContractError && error.code === 'permissions');
});

test('pilot replay uses native response normalization, widened Haiku 5.5 and a calibrated judge', async () => {
  const haiku55 = { providerId: 'anthropic', model: 'claude-haiku-5-5' };
  const full = {
    es: 'A?ade la t?cnica al t?tulo para que quien busque una soluci?n entienda desde el inicio c?mo funciona el m?todo.',
    en: 'Add the method to the title for people who search for the specific technique.',
  };
  const getTask = async identity => ({ async create(params) {
    const { providerId, model } = identity.benchmark;
    const grading = identity.instructionsVersion === 'profitability-rubric-v1';
    const request = {
      requestId: 'synthetic-pilot', taskType: task, contractVersion: '1.0', inputVersion: 'messages-v1',
      language: identity.language, instructions: '', instructionsVersion: identity.instructionsVersion,
      messages: [{ role: 'user', content: [{ type: 'text', text: params.messages[0].content }] }],
      requiredCapabilities: ['text', 'json'], outputSchema: identity.outputSchema,
      toolPolicy: { maxCalls: 0, allowed: [] },
      budget: { currency: 'USD', maxCostMicros: 500000, maxOutputTokens: params.max_tokens, deadlineMs: 1000 },
    };
    assert(params.max_tokens <= 200, 'The same SEO facade cap applies to generation and the judge');
    let body;
    if (grading) {
      const { answers } = JSON.parse(params.messages[0].content.split('\n')[1]);
      body = Object.fromEntries(Object.entries(answers).map(([label, answer]) => {
        const points = answer?.en === full.en ? 3 : typeof answer === 'object' && !/viral|millions|millones/i.test(answer?.en) ? 4 : 0;
        return [label, { grounding: points, actionability: points, taskFit: points }];
      }));
    } else body = full;
    const data = JSON.stringify(body);
    const normalized = providerId === 'openai'
      ? normalizeOpenAI({ status: 'completed', output: [{ type: 'message', role: 'assistant', status: 'completed',
        content: [{ type: 'output_text', text: data }] }], usage: { input_tokens: 133, output_tokens: 130 } }, request)
      : (() => {
        const simulatedReply = cap => ({ stop_reason: !grading && model === haiku55.model && cap < 265 ? 'max_tokens' : 'end_turn',
          content: [{ type: 'text', text: !grading && model === haiku55.model && cap < 265 ? '{"es":"' :
            model === active.model ? '\n  ```json\n' + data + '\n```\n' : data }],
          usage: { input_tokens: 210, output_tokens: Math.min(cap, model === haiku55.model ? 265 : 142) } });
        const effective = withModelOutputTokens(request, model);
        if (!grading && model === haiku55.model) {
          const old = normalizeAnthropic(simulatedReply(params.max_tokens), request, model);
          assert.equal(old.status, 'incomplete');
          assert.equal(old.usage.outputTokens, 200);
          assert.equal(toMessage(effective, model).max_tokens, 512);
        }
        return normalizeAnthropic(simulatedReply(effective.budget.maxOutputTokens), effective, model);
      })();
    return receipt(identity, body, 50, { ...normalized, usage: { ...normalized.usage, currency: 'USD',
      costMicros: 50, priceVersion: 'synthetic', estimated: false } });
  } });
  const result = await runProfitabilityBenchmark({ task, selections: [haiku55, candidate], active, revision,
    withJudge: true, origin, signal, getTask });
  for (const row of result.results.flatMap(group => group.cases)) {
    assert(Object.values(row.checks).every(Boolean));
    assert.equal(row.judgeStatus, 'scored');
    assert.equal(row.score, 75);
  }
});

test('completed answers with failed checks are judged and skipped cases have a cause', async () => {
  const mock = fake({ judge: true, change: (identity, index) => {
    if (index === 1) return receipt(identity, null, 50, { status: 'failed', error: { code: 'invalid_format' }, text: 'Not JSON' });
    if (index === 3) return receipt(identity, null, 50, { status: 'incomplete', text: '' });
  } });
  const result = await bench(mock, true);
  const [invalid, incomplete] = result.results[0].cases;
  assert.equal(invalid.checks.json, false);
  assert.equal(invalid.checks.complete, true);
  assert.equal(invalid.judgeStatus, 'scored');
  assert.equal(incomplete.judgeStatus, 'generation-incomplete');
  assert.equal(incomplete.judge, null);
  assert.equal((await bench(fake())).results[0].cases[0].judgeStatus, 'disabled');
});
