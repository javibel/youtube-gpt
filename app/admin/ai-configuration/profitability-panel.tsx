'use client';
import { useRef, useState, type FormEvent } from 'react';
import type { BenchmarkTask, ModelSelection } from '@/lib/ai/benchmark-policy.cjs';
import type { BenchmarkReport } from '@/lib/ai/profitability-benchmark';
import type { Recommendation } from '@/lib/ai/profitability-recommendation';

type Result = { benchmark: BenchmarkReport; recommendation: Recommendation; fresh: boolean; proposal: string | null; email: 'sent' | 'error'; emailReason: string | null };
const usd = (micros: number | null | undefined) => micros == null ? 'Sin datos'
  : (micros / 1000000).toLocaleString('es-ES', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const number = (value: number | null | undefined) => value == null ? 'Sin datos' : value.toFixed(2);
const emailErrors: Record<string, string> = {
  'missing-owner': 'Falta configurar el destinatario del resumen.',
  'missing-mail-configuration': 'El transporte de correo carece de configuración.',
  'invalid-message': 'La dirección o el mensaje del propietario no es válido.',
  'configuration-changed': 'La configuración del banco cambió durante la ejecución.',
  'benchmark-expired': 'El banco agotó el tiempo disponible.',
  'not-issued': 'El envío perdió su autorización antes de salir.',
  'receipt-timeout': 'Resend no confirmó el envío dentro del plazo.',
  'invalid-receipt': 'Resend devolvió una confirmación inválida.',
  transport: 'La conexión con Resend terminó sin confirmación.',
};

function profitabilityEmailMessage(email: Result['email'], reason: Result['emailReason']) {
  if (email === 'sent') return 'Correo enviado a Resend. El proveedor aceptó el resumen.';
  const detail = reason && /^http-[45]\d\d$/.test(reason)
    ? 'Resend respondió con HTTP ' + reason.slice(5) + '.'
    : emailErrors[reason ?? ''] ?? 'No se obtuvo confirmación del proveedor.';
  return 'Error de correo. ' + detail;
}

export default function ProfitabilityPanel({ tasks }: { tasks: { task: BenchmarkTask; models: ModelSelection[] }[] }) {
  const [task, setTask] = useState(tasks[0].task);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const models = tasks.find(entry => entry.task === task)?.models ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    const form = new FormData(event.currentTarget);
    const checked = form.getAll('candidate');
    const choices = models.filter(option => checked.includes(option.model));
    if (!choices.length) { setError('Selecciona al menos un modelo para comparar.'); return; }
    let history: unknown;
    try {
      const raw = String(form.get('history') ?? '').trim();
      if (raw) history = JSON.parse(raw);
    } catch { setError('El informe de costes debe ser JSON válido.'); return; }
    running.current = true;
    setBusy(true); setError(''); setResult(null);
    try {
      const response = await fetch('/api/admin/ai-profitability', { method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task, selections: choices, judge: form.has('judge'), history }) });
      const value = await response.json();
      if (!response.ok) throw Error(value?.error ?? 'Banco no disponible');
      setResult(value);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'No se pudo confirmar la ejecución.');
    } finally { running.current = false; setBusy(false); }
  }

  return <section className="yv-card p-6 space-y-4">
    <h2 className="text-lg font-semibold">Rentabilidad por tarea</h2>
    <p>Compara modelos con datos sintéticos. Se añade el modelo activo y se aplica un máximo de 0,50 USD por ejecución.</p>
    <form onSubmit={submit} className="space-y-4" aria-busy={busy}>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block">Tarea
          <select className="ml-3 border rounded p-2" value={task} onChange={event => {
            const next = tasks.find(entry => entry.task === event.target.value);
            if (next) setTask(next.task);
          }}>
            {tasks.map(entry => <option key={entry.task}>{entry.task}</option>)}
          </select>
        </label>
        <fieldset key={task}>
          <legend>Modelos para comparar</legend>
          {models.map(option => <label key={option.model} className="mr-4 inline-flex gap-2">
            <input type="checkbox" name="candidate" value={option.model} />{option.providerId} · {option.model}
          </label>)}
        </fieldset>
        <label className="flex gap-2"><input type="checkbox" name="judge" defaultChecked /> Evaluar con juez cruzado</label>
        <label className="block">Informe de costes (valor JSON de la columna informe, opcional)
          <textarea name="history" className="block w-full border rounded p-2" rows={3} maxLength={240000} />
        </label>
        <button type="submit" className="rounded border px-4 py-2">{busy ? 'Ejecutando…' : 'Ejecutar y enviar resumen al propietario'}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div className="space-y-3" role="status">
      <p>Modelo actual: {result.recommendation.current.model}. Mejor candidato: {result.recommendation.best?.selection.model ?? 'Ninguno recomendado'}.</p>
      <p>Gasto mensual actual estimado: {usd(result.recommendation.history?.monthlyMicros)}.
        {' '}Gasto confirmado del banco: {usd(result.benchmark.confirmedCostMicros)}.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>
            <th scope="col">Candidato</th><th scope="col">Veredicto</th><th scope="col">Diferencia de calidad</th>
            <th scope="col">Ahorro medido</th><th scope="col">Ahorro mensual estimado</th>
          </tr></thead>
          <tbody>{result.recommendation.comparisons.map(item => (
            <tr key={item.selection.providerId + '/' + item.selection.model}>
              <th scope="row">{item.selection.providerId} · {item.selection.model}</th>
              <td>{item.verdictLabel}{item.reason && <p>{item.reason}</p>}</td>
              <td>{item.qualityDelta === null ? 'Sin datos' : number(item.qualityDelta) + ' puntos'}</td>
              <td>{item.savingsPercent === null ? 'Sin datos' : number(item.savingsPercent) + ' %'}</td>
              <td>{usd(item.monthlySavingsMicros)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {!result.fresh && <p>El informe ya no coincide con la revisión o la ejecución ha expirado.</p>}
      {result.proposal && <a className="underline" href={result.proposal}>Revisar el modelo propuesto</a>}
      <p role="status">{profitabilityEmailMessage(result.email, result.emailReason)}</p>
      <details>
        <summary>Ver resultados y estados</summary>
        <pre className="overflow-auto text-xs">{JSON.stringify(result.benchmark, null, 2)}</pre>
      </details>
    </div>}
  </section>;
}
