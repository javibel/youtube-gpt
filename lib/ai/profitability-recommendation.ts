import type { Configuration } from '@/contracts/ai/v1/core.cjs';
import { candidatesFor, sameModel, type BenchmarkTask, type ModelSelection } from './benchmark-policy.cjs';
import type { BenchmarkReport } from './profitability-benchmark';

export type Proposal = ModelSelection & { task: BenchmarkTask; revision: string };
export type Recommendation = ReturnType<typeof recommendProfitability>;

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const since = Date.parse('2026-11-10T23:00:00Z');
const day = 86400000;
const minSavingsPercent = 20;
const verdictLabels = {
  recommend: 'Recomendado',
  'insufficient-evidence': 'Sin evidencia',
  'objective-regression': 'Empeora una comprobación objetiva',
  'judge-regression': 'Baja la calidad según el juez',
  'insufficient-savings': 'Ahorro inferior al umbral',
} as const;

export function currentModel(config: Configuration, task: BenchmarkTask): ModelSelection | undefined {
  return config.exceptions.find(ex => ex.scope === 'task' && ex.id === task)?.selection
    ?? config.profiles[config.activeProfile]?.[task];
}

export function readProposal(query: Record<string, string | string[] | undefined>): Proposal | undefined {
  const { task, provider, model, revision } = query;
  if (typeof task !== 'string' || typeof provider !== 'string' || typeof model !== 'string' ||
      typeof revision !== 'string' || !/^[-\w.]{1,128}$/.test(revision) ||
      !candidatesFor(task).some(candidate => sameModel(candidate, { providerId: provider, model }))) return;
  return { task: task as BenchmarkTask, providerId: provider, model, revision };
}

export function proposalURL(origin: URL, proposal: Proposal) {
  const url = new URL('/admin/ai-configuration', origin);
  url.search = new URLSearchParams({ task: proposal.task, provider: proposal.providerId, model: proposal.model, revision: proposal.revision }).toString();
  return url.href;
}

export function historicalCost(report: unknown, task: BenchmarkTask, current: ModelSelection, now = Date.now()) {
  if (!record(report) || report.version !== 1 || report.projection_days !== 30 || typeof report.since !== 'string' ||
      Date.parse(report.since) !== since || typeof report.through !== 'string' || !Array.isArray(report.tasks) || !Array.isArray(report.models)) return null;
  const through = Date.parse(report.through);
  if (!Number.isFinite(through) || through <= since || through > now + 60000 || now - through > 14 * day) return null;
  const taskRows = report.tasks.filter(row => record(row) && row.scope === 'web' && row.task === task && row.currency === 'USD');
  const modelRows = report.models.filter(row => record(row) && row.scope === 'web' && row.task === task && row.currency === 'USD' &&
    row.provider === current.providerId && row.model === current.model);
  if (taskRows.length !== 1 || modelRows.length !== 1) return null;
  const [whole] = taskRows;
  const [active] = modelRows;
  if (!count(whole.dispatched_calls) || !positive(whole.monthly_calls) ||
      !count(active.priced_calls) || active.priced_calls === 0 || !count(active.dispatched_calls) ||
      active.priced_calls > active.dispatched_calls || active.dispatched_calls > whole.dispatched_calls ||
      !count(active.settled_micros) || !count(whole.settled_micros) || whole.settled_micros < active.settled_micros ||
      !positive(active.avg_settled_micros)) return null;
  const projectedCalls = whole.dispatched_calls * 30 * day / (through - since);
  const unitMicros = active.settled_micros / active.priced_calls;
  if (Math.abs(projectedCalls - whole.monthly_calls) > 0.00006 || Math.abs(unitMicros - active.avg_settled_micros) > 0.00006) return null;
  return { monthlyCalls: projectedCalls, monthlyMicros: projectedCalls * unitMicros, pricedCalls: active.priced_calls,
    currentDispatchedCalls: active.dispatched_calls, through: new Date(through).toISOString() };
}

export function recommendationThresholds(env: { minSavings?: string; judgeTolerance?: string }) {
  const threshold = (value: string | undefined, fallback: number) => {
    if (value === undefined) return fallback;
    const number = Number(value);
    if (!value.trim() || !Number.isFinite(number) || number < 0 || number > 100) throw Error('Invalid profitability threshold');
    return number;
  };
  return { minSavings: Math.max(minSavingsPercent, threshold(env.minSavings, minSavingsPercent)),
    judgeTolerance: threshold(env.judgeTolerance, 0) };
}

export function recommendProfitability(report: BenchmarkReport, history: ReturnType<typeof historicalCost>,
  thresholds: ReturnType<typeof recommendationThresholds>) {
  const baseline = report.results.find(result => sameModel(result.selection, report.active));
  const measuredCost = (rows: NonNullable<typeof baseline>['cases'] | undefined) => rows?.length && rows.every(item =>
    item.costMicros !== null && !item.estimated && item.inputTokens !== null && item.outputTokens !== null
    ) ? rows.reduce((sum, item) => sum + item.costMicros!, 0) : null;
  const currentCost = measuredCost(baseline?.cases);
  const comparisons = report.results.filter(result => !sameModel(result.selection, report.active)).map(candidate => {
    const byFixture = new Map(candidate.cases.map(row => [row.fixture, row]));
    const paired = baseline?.cases.flatMap(current => {
      const next = byFixture.get(current.fixture);
      return next ? [{ current, next }] : [];
    }) ?? [];
    const pairedAll = paired.length > 0 && paired.length === baseline?.cases.length && paired.length === candidate.cases.length
      && new Set(paired.map(({ current }) => current.fixture)).size === paired.length;
    const objectiveRegression = paired.some(({ current, next }) =>
      Object.entries(current.checks).some(([name, passed]) => passed && !next.checks[name as keyof typeof current.checks]));
    const sameProvider = candidate.selection.providerId === report.active.providerId;
    const unscored = paired.flatMap(({ current, next }) => [current, next].filter(row => !Number.isFinite(row.score)));
    const comparableJudges = !sameProvider || paired.every(({ current, next }) =>
      current.judge?.selection.providerId !== report.active.providerId && sameModel(current.judge?.selection, next.judge?.selection));
    const qualityDelta = pairedAll && unscored.length === 0 && comparableJudges
      ? paired.reduce((sum, { current, next }) => sum + next.score! - current.score!, 0) / paired.length : null;
    const cost = measuredCost(candidate.cases);
    const savingsPercent = pairedAll && currentCost !== null && currentCost > 0 && cost !== null
      ? 100 * (currentCost - cost) / currentCost : null;
    const monthlySavingsMicros = savingsPercent !== null && history ? history.monthlyMicros * savingsPercent / 100 : null;
    const missingScores = [...new Set(unscored.map(row => row.judgeStatus ?? 'sin nota'))];
    const evidenceReason = !pairedAll ? 'Faltan casos comparables.'
      : savingsPercent === null ? 'Faltan costes medidos de generación.' + (report.stopReason ? ' Parada: ' + report.stopReason + '.' : '')
      : unscored.length ? 'Faltan notas del juez (' + missingScores.join(', ') + ').'
      : !comparableJudges ? 'Las notas requieren el mismo juez externo para ambos modelos.'
      : null;
    const verdict = !pairedAll || savingsPercent === null ? 'insufficient-evidence'
      : objectiveRegression ? 'objective-regression'
      : qualityDelta === null ? 'insufficient-evidence'
      : qualityDelta < -thresholds.judgeTolerance ? 'judge-regression'
      : savingsPercent < thresholds.minSavings ? 'insufficient-savings' : 'recommend';
    const reason = verdict === 'insufficient-evidence' ? evidenceReason : null;
    return { selection: candidate.selection, objectiveRegression, qualityDelta, savingsPercent, monthlySavingsMicros,
      verdict, verdictLabel: verdictLabels[verdict], reason };
  }).sort((a, b) => Number(b.verdict === 'recommend') - Number(a.verdict === 'recommend')
    || (b.savingsPercent ?? -Infinity) - (a.savingsPercent ?? -Infinity)
    || (b.qualityDelta ?? -Infinity) - (a.qualityDelta ?? -Infinity)
    || a.selection.model.localeCompare(b.selection.model));
  const best = comparisons.find(item => item.verdict === 'recommend') ?? null;
  return { task: report.task, revision: report.revision, current: report.active, history, thresholds, best, comparisons };
}
