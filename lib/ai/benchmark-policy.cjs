'use strict';
const { ContractError } = require('../../contracts/ai/v1/core.cjs');
const release = require('./ytubviral-native-release.json');
const { openaiProviderId } = require('./web-provider-profiles.json');
const { isClaude55 } = require('./adapters/anthropic-5-5.cjs');

const benchmarkService = 'ai-profitability-benchmark/v1';
const benchmarkRubric = 'profitability-rubric-v1';
const benchmarkCapMicros = 500000;
const benchmarkTasks = Object.freeze(['public.seo-tip', 'public.thumbnail-review', 'youtube.thumbnail-review']);
const allowedProviders = Object.freeze(['anthropic', openaiProviderId]);

function candidatesFor(task) {
  if (!benchmarkTasks.includes(task)) return [];
  const definition = release.taskCatalog[task];
  const baseline = release.configuration.profiles[release.configuration.activeProfile][task];
  // The legacy URL-image quote only covers the preserved Haiku. Claude 5.5
  // benchmarks use counted embedded fixtures, including on the private task.
  const vision = task !== 'public.seo-tip';
  const required = new Set([...definition.capabilities, ...(vision ? ['vision'] : [])]);
  return allowedProviders.flatMap(providerId => {
    const models = providerId === 'anthropic' ? release.models : release.openaiModels;
    return Object.entries(models).filter(([model, entry]) =>
      entry.verified && entry.executors.includes('ai') && [...required].every(cap => entry.capabilities.includes(cap))
      && !(vision && providerId === 'anthropic' && model !== baseline.model && !isClaude55(model))
    ).map(([model]) => ({ providerId, model }));
  });
}
function sameModel(left, right) {
  return !!left && !!right && left.providerId === right.providerId && left.model === right.model;
}
function judgeFor(task, evaluated, baseline = evaluated) {
  // A same-provider pair shares a single external judge. A mixed pair retains
  // the existing reciprocal cross-provider judges and calibrated anchors.
  const providerId = baseline.providerId === evaluated.providerId
    ? allowedProviders.find(provider => provider !== baseline.providerId) : baseline.providerId;
  const model = providerId === 'anthropic' ? release.configuration.profiles[release.configuration.activeProfile][task].model
    : require('./web-provider-profiles.json').publicModel;
  return candidatesFor(task).find(option => sameModel(option, { providerId, model }));
}
function judgeOutputTokens(model) {
  const limits = Object.hasOwn(release.judgeOutputTokens, model) && release.judgeOutputTokens[model];
  if (!limits) throw new ContractError('configuration', 'Benchmark judge has no declared output allowance');
  return limits;
}
function benchmarkVariant(task, admission) {
  const { revision, providerId, model, remainingMicros } = admission ?? {};
  if (!candidatesFor(task).some(candidate => sameModel(candidate, { providerId, model }))
    || typeof revision !== 'string' || !revision || revision.length > 128
    || !Number.isSafeInteger(remainingMicros) || remainingMicros <= 0 || remainingMicros > benchmarkCapMicros) {
    throw new ContractError('permissions', 'Benchmark selection or ceiling is outside the release');
  }
  return Object.freeze({
    id: JSON.stringify([benchmarkService, task, revision, providerId, model]),
    select(config, request, context) {
      if (config.revision !== revision || request.taskType !== task || context.agentId !== undefined ||
        context.executor !== 'ai' || request.toolPolicy.maxCalls !== 0 ||
        request.budget.currency !== 'USD' || request.budget.maxCostMicros > remainingMicros) {
        throw new ContractError('configuration', 'Benchmark baseline or admission changed');
      }
      return { ...config, exceptions: [
        ...config.exceptions.filter(ex => ex.scope !== 'task' || ex.id !== task),
        { scope: 'task', id: task, selection: { providerId, model }, reason: 'Synthetic benchmark', authorizedBy: benchmarkService },
      ] };
    },
  });
}
module.exports = { benchmarkService, benchmarkRubric, benchmarkCapMicros, benchmarkTasks, candidatesFor, sameModel, judgeFor, judgeOutputTokens, benchmarkVariant };
