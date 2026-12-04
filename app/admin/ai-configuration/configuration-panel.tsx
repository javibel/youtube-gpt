'use client';
import { useSession } from 'next-auth/react';
import type { Proposal } from '@/lib/ai/profitability-recommendation';
import { useConfigurationPanel, openaiProviderId } from '@/lib/use-configuration-panel';
const button = 'rounded-lg border px-4 py-2 text-sm disabled:opacity-40';

export default function ConfigurationPanel({ proposal }: { proposal?: Proposal } = {}) {
  const { data: session, status } = useSession();
  const { configuration, profile, reason, preview, attempt, checked, previousRevision, busy, message, error, observationStarted, observationRequestIds,
    changeScope, providerId, providerOptions, operatingBudget, proposedModel, setChangeScope, setProviderId,
    refresh, prepare, activate, createObservations, setProfile, setReason } = useConfigurationPanel(session?.user?.id, session?.user?.email, status, proposal);
  const supported = !providerOptions || changeScope === 'web' || providerOptions.tasks.find(t => t.task === changeScope)?.providers.includes(providerId);
  const usd = (micros:number) => (micros / 1000000).toLocaleString('es-ES',{style:'currency',currency:'USD',maximumFractionDigits:4});

  return <section className="space-y-5" aria-busy={busy}>
    {error && <p role="alert" className="rounded-lg border border-red-400 p-4">{error}</p>}
    {message && <p role="status" className="rounded-lg border p-4">{message}</p>}
    {!configuration ? <div className="yv-card p-6"><p>{busy ? 'Consultando perfiles…' : 'No hay una configuración disponible para gestionar.'}</p>
      {!busy && <button className={`${button} mt-4`} onClick={refresh}>Volver a consultar</button>}
    </div> : <>
      <div className="yv-card p-6 space-y-4">
        <p>Perfil activo: <strong>{configuration.activeProfile}</strong></p>
        <button className={button} disabled={busy} onClick={refresh}>Actualizar estado</button>
        {providerOptions ? <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">Alcance
            <select aria-label="Alcance" className="mt-2 block w-full rounded-lg border bg-transparent p-3" value={changeScope} disabled={busy || !!attempt} onChange={e => setChangeScope(e.target.value)}>
              <option value="web">Toda la web</option>
              {providerOptions.tasks.map(t => <option key={t.task} value={t.task}>{t.task}</option>)}
            </select>
          </label>
          <label className="block">Proveedor
            <select aria-label="Proveedor" className="mt-2 block w-full rounded-lg border bg-transparent p-3" value={providerId} disabled={busy || !!attempt} onChange={e => setProviderId(e.target.value)}>
              <option value="anthropic">Claude</option><option value={openaiProviderId}>OpenAI</option>
            </select>
          </label>
          {!supported && <p role="status">Esta tarea conserva Claude porque requiere una capacidad aún no verificada en OpenAI.</p>}
        </div> : <label className="block">Perfil que quieres utilizar
          <select className="mt-2 block w-full rounded-lg border bg-transparent p-3" value={profile} disabled={busy || !!attempt} onChange={e => setProfile(e.target.value)}>
            {Object.keys(configuration.profiles).map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>}
        {proposedModel && <p>Modelo propuesto: <strong>{proposedModel}</strong></p>}
        <label className="block">Motivo del cambio
          <textarea className="mt-2 block w-full rounded-lg border bg-transparent p-3" rows={2} maxLength={1000} value={reason} disabled={busy || !!attempt} onChange={e => setReason(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-3">
          <button className={button} disabled={busy || !!attempt || !reason.trim() || !supported || (!providerOptions && profile === configuration.activeProfile)} onClick={() => prepare()}>Revisar cambio</button>
          {previousRevision && <button className={button} disabled={busy || !!attempt || !reason.trim()} onClick={() => prepare(true)}>Revisar vuelta al perfil anterior</button>}
        </div>
      </div>
      {providerOptions && <div className="yv-card p-6 space-y-3">
        <h2 className="text-lg font-semibold">Gasto del mes</h2>
        {operatingBudget ? <p>{operatingBudget.budgetId.slice(-7)} · Liquidado: {usd(operatingBudget.settledMicros)} · Reservado: {usd(operatingBudget.reservedMicros)} · Límite: {usd(operatingBudget.limitMicros)}{operatingBudget.blocked || operatingBudget.settledMicros + operatingBudget.reservedMicros >= operatingBudget.limitMicros ? ' · Presupuesto agotado o bloqueado' : ''}</p> : <p>Gasto no disponible. Actualiza el estado para volver a consultarlo.</p>}
        <h2 className="text-lg font-semibold">Asignaciones conservadas</h2>
        <p>Las tareas del agente y las imágenes de Ideogram se mantienen. El cambio global conserva las excepciones por tarea.</p>
        {providerId === openaiProviderId && <ul className="list-disc pl-5">{providerOptions.preserved.map(t => <li key={t.task}>{t.task}: {t.selection.providerId}. {t.reason}</li>)}</ul>}
        {configuration.exceptions.length > 0 && <ul className="list-disc pl-5" aria-label="Excepciones actuales">{configuration.exceptions.map(e => <li key={`${e.scope}:${e.id}`}>{e.id}: {e.selection.providerId} · {e.selection.model}. {e.reason}</li>)}</ul>}
      </div>}
      <div className="yv-card p-6 space-y-4">
        <h2 className="text-lg font-semibold">Comprobación del agente</h2>
        <p>Crea las cinco comprobaciones de credencial y modelos para que el agente confirme su disponibilidad. Caducan a los cinco minutos.</p>
        <button className={button} disabled={busy || observationStarted} onClick={createObservations}>Preparar comprobación del agente</button>
        {observationRequestIds.length > 0 && <div>
          <p>Identificadores para el enrolamiento. Crear las comprobaciones no activa el agente.</p>
          <ul className="mt-2 space-y-1" aria-label="Comprobaciones del agente">{observationRequestIds.map(id => <li key={id}><code className="select-all break-all">{id}</code></li>)}</ul>
        </div>}
      </div>
      {preview && <div className="yv-card p-6 space-y-4">
        <h2 className="text-lg font-semibold">Previsualización: {preview.activeProfile}</h2>
        <p>Compatibilidad y disponibilidad comprobadas. Se verificarán de nuevo al activar.</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr><th className="p-2">Tarea</th><th className="p-2">Agente</th><th className="p-2">Proveedor</th><th className="p-2">Modelo</th></tr></thead>
          <tbody>{preview.assignments.filter(row => row.profile === preview.activeProfile).map(row => <tr key={`${row.taskType}:${row.agentId ?? ''}`}><td className="p-2">{row.taskType}</td><td className="p-2">{row.agentId ?? 'General'}</td><td className="p-2">{row.providerId}</td><td className="p-2">{row.model}</td></tr>)}</tbody>
        </table></div>
        {preview.exceptions.length > 0 && <div><h3 className="font-semibold">Excepciones que se mantienen</h3><ul className="list-disc pl-5">{preview.exceptions.map(item => <li key={`${item.scope}:${item.id}`}>{item.id}: {item.selection.providerId} · {item.selection.model}. {item.reason}</li>)}</ul></div>}
        <button className={button} disabled={busy || (!!attempt && !checked)} onClick={activate}>Activar este perfil</button>
      </div>}
    </>}
  </section>;
}
