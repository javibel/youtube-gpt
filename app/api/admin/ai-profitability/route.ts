import { requireAdmin } from '@/lib/auth-guards';
import { getConfigurationService } from '@/lib/ai/configuration-runtime';
import { waitForOperationalWebRuntime } from '@/lib/ai/operational-readiness';
import { getMessagesTask } from '@/lib/ai/task-runtime';
import { benchmarkTasks, candidatesFor, sameModel, type BenchmarkTask, type ModelSelection } from '@/lib/ai/benchmark-policy.cjs';
import { runProfitabilityBenchmark } from '@/lib/ai/profitability-benchmark';
import { currentModel, historicalCost, proposalURL, recommendProfitability, recommendationThresholds, type Recommendation } from '@/lib/ai/profitability-recommendation';
import { profitabilityContractHeader, profitabilityContractVersion, profitabilityReloadMessage, type ProfitabilityResponse } from '@/lib/ai/profitability-response';
import { dispatchDomainEmailOriginal, domainEmailFailure, prepareDomainEmailOriginal } from '@/lib/send-email';

export const runtime = 'nodejs';
export const maxDuration = 300;
const bodyLimit = 256 * 1024;
const json = (body: object, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const configurationOrigin = () => {
  const origin = new URL(process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? '');
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash) throw Error('Invalid origin');
  return origin;
};
async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error('Missing body');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, content = '', finished = false;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) { finished = true; break; }
      size += part.value.byteLength;
      if (size > bodyLimit) throw Error('Report too large');
      content += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(content + decoder.decode());
  } finally {
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
const usd = (micros: number | null | undefined) => micros == null ? 'sin datos'
  : (micros / 1000000).toLocaleString('es-ES', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const fixed = (value: number | null | undefined) => value == null ? 'sin datos' : value.toFixed(2);
const emailEscape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export async function POST(request: Request) {
  if (process.env.AI_PROFITABILITY_MANUAL_ENABLED !== 'true') return json({ error: 'Banco desactivado' }, 404);
  try {
    const origin = configurationOrigin();
    if (request.headers.get('origin') !== origin.origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'Origen no autorizado' }, 403);
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return json({ error: 'Formato inválido' }, 400);
    const gate = await requireAdmin();
    if (!gate.ok) return gate.response;
    if (request.headers.get(profitabilityContractHeader) !== profitabilityContractVersion) {
      return json({ error: profitabilityReloadMessage, contractVersion: profitabilityContractVersion }, 409);
    }
    const data = await readBody(request).catch(() => null);
    if (!data || !benchmarkTasks.includes(data.task) || !Array.isArray(data.selections) ||
        data.selections.length < 1 || data.selections.length > 7 || typeof data.judge !== 'boolean') return json({ error: 'Selección no válida' }, 400);
    const task = data.task as BenchmarkTask;
    const allowed = candidatesFor(task);
    const candidates = data.selections as ModelSelection[];
    if (candidates.some(candidate => !allowed.some(option => sameModel(candidate, option)))) return json({ error: 'Modelo fuera del catálogo de la tarea' }, 400);
    const thresholds = recommendationThresholds({ minSavings: process.env.AI_PROFITABILITY_MIN_SAVINGS_PERCENT,
      judgeTolerance: process.env.AI_PROFITABILITY_JUDGE_TOLERANCE });
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(240000)]);
    await waitForOperationalWebRuntime();
    const configuration = getConfigurationService();
    const config = await configuration?.current();
    if (!config || signal.aborted) return json({ error: 'Configuración no disponible' }, 503);
    const active = currentModel(config, task);
    if (!allowed.some(option => sameModel(active, option)) || !candidates.some(option => !sameModel(active, option))) {
      return json({ error: 'Selecciona al menos un modelo distinto del activo y compatible con la tarea' }, 400);
    }
    const history = historicalCost(data.history, task, active!);
    const benchmark = await runProfitabilityBenchmark({ task, selections: candidates, active: active!, revision: config.revision,
      withJudge: data.judge, origin, signal, getTask: getMessagesTask });
    const recommendation: Recommendation = recommendProfitability(benchmark, history, thresholds);
    const head = await configuration!.current().catch(() => null);
    const fresh = head?.revision === config.revision && !signal.aborted;
    const best = recommendation.best;
    const proposal = fresh && best?.verdict === 'recommend'
      ? proposalURL(origin, { ...best.selection, task, revision: config.revision }) : null;

    let email: 'sent' | 'error' = 'error';
    let emailReason: string | null = signal.aborted ? 'benchmark-expired' : 'configuration-changed';
    const owner = process.env.OWNER_EMAIL?.trim();
    if (fresh && owner) {
      const lines = [
        `Tarea: ${task}`,
        `Actual: ${active!.providerId} / ${active!.model}`,
        `Mejor candidato: ${best ? best.selection.providerId + ' / ' + best.selection.model : 'ninguno recomendado'}`,
        `Gasto mensual actual estimado: ${usd(history?.monthlyMicros)}`,
        `Gasto del banco confirmado: ${usd(benchmark.confirmedCostMicros)}`,
        ...recommendation.comparisons.map(item => [
          `${item.selection.providerId} / ${item.selection.model} · ${item.verdictLabel}.`,
          item.reason,
          `Diferencia de calidad: ${item.qualityDelta === null ? 'sin datos' : fixed(item.qualityDelta) + ' puntos'}.`,
          `Ahorro medido: ${item.savingsPercent === null ? 'sin datos' : fixed(item.savingsPercent) + ' %'}.`,
          `Ahorro mensual estimado: ${usd(item.monthlySavingsMicros)}.`,
        ].filter(Boolean).join(' ')),
      ];
      const url = proposal ?? new URL('/admin/ai-configuration', origin).href;
      const original = prepareDomainEmailOriginal({ to: owner, subject: 'YTubViral | Rentabilidad de ' + task,
        text: [...lines, 'Panel: ' + url].join('\n'),
        html: lines.map(line => '<p>' + emailEscape(line) + '</p>').join('') +
          '<p><a href="' + emailEscape(url) + '">Revisar en el panel</a></p>', isTransactional: true }, () => {
        if (signal.aborted || process.env.AI_PROFITABILITY_MANUAL_ENABLED !== 'true' || process.env.OWNER_EMAIL?.trim() !== owner) throw Error('Expiró el envío');
      });
      if (!original) {
        emailReason = 'invalid-message';
      } else {
        const dispatch = dispatchDomainEmailOriginal(original);
        // Wait for the original's ACK without retrying or cancelling a send
        // whose outcome may become known after this HTTP request stops waiting.
        const wait = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
        const outcome = await new Promise<Awaited<typeof dispatch> | 'receipt-timeout'>(resolve => {
          const abort = () => resolve('receipt-timeout');
          wait.addEventListener('abort', abort, { once: true });
          if (wait.aborted) abort();
          void dispatch.then(resolve, () => resolve('unconfirmed')).finally(() => wait.removeEventListener('abort', abort));
        });
        if (outcome === 'provider-accepted') {
          email = 'sent';
          emailReason = null;
        } else {
          emailReason = outcome === 'not-configured' ? 'missing-mail-configuration'
            : outcome === 'unconfirmed' ? domainEmailFailure(original) ?? 'unconfirmed'
            : outcome;
        }
      }
    } else if (fresh && !owner) {
      emailReason = 'missing-owner';
    }
    return json({ contractVersion: profitabilityContractVersion, benchmark, recommendation, fresh, proposal, email, emailReason } satisfies ProfitabilityResponse);
  } catch {
    return json({ error: 'No se pudo confirmar la ejecución del banco. Revisa el presupuesto antes de repetir.' }, 503);
  }
}
