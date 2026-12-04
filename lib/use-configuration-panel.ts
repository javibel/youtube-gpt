'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Configuration } from '@/contracts/ai/v1/core.cjs';
import { openaiProviderId } from '@/lib/ai/web-provider-profiles.json';
export { openaiProviderId };
import { createClientReadWait } from '@/lib/client-read-wait';
import type { Proposal } from '@/lib/ai/profitability-recommendation';

type Preview = { previewId: string; expiresAt: number; previousRevision: string | null; revision: string; activeProfile: string;
  assignments: { profile: string; taskType: string; agentId: string | null; providerId: string; model: string }[];
  exceptions: Configuration['exceptions'] };
type Flight = { waiting: ReturnType<typeof createClientReadWait>; promise: Promise<void> | null };
type ProviderOptions = {tasks:{task:string;providers:string[]}[];preserved:{task:string;reason:string;selection:{providerId:string;model:string}}[]};
type OperatingBudget = {budgetId:string;currency:'USD';limitMicros:number;reservedMicros:number;settledMicros:number;blocked:boolean};
const endpoint = '/api/admin/ai-configuration';
const uncertain = 'No se pudo confirmar la activación. Consulta el estado antes de intentarlo de nuevo.';
const initial = () => ({ configuration: null as Configuration | null, profile: '', reason: '', preview: null as Preview | null,
  changeScope: 'web', providerId: 'anthropic', providerOptions: null as ProviderOptions | null, operatingBudget: null as OperatingBudget | null,
  attempt: null as Preview | null, checked: false, previousRevision: null as string | null,
  useProposal: false, readBusy: false, commandBusy: false, loaded: false, message: '', error: '',
  observationStarted: false, observationRequestIds: [] as string[] });
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const label = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 1000;
const selection = (v: unknown) => record(v) && label(v.providerId) && label(v.model);
function providerOptions(value: unknown): ProviderOptions | null {
  if (value == null) return null;
  if (!record(value) || !Array.isArray(value.tasks) || !value.tasks.every(t => record(t) && label(t.task) && Array.isArray(t.providers) && t.providers.length > 0 && t.providers.every(p => ['anthropic',openaiProviderId].includes(String(p))))
    || !Array.isArray(value.preserved) || !value.preserved.every(t => record(t) && label(t.task) && label(t.reason) && selection(t.selection))) throw Error('Invalid provider options');
  return value as ProviderOptions;
}
function operatingBudget(value: unknown): OperatingBudget | null {
  if (value == null) return null;
  if (!record(value) || typeof value.budgetId !== 'string' || !/^ytv-operating-models:\d{4}-(0[1-9]|1[0-2])$/.test(value.budgetId) || value.currency !== 'USD' || typeof value.blocked !== 'boolean'
    || !['limitMicros','reservedMicros','settledMicros'].every(k => Number.isSafeInteger(value[k]) && (value[k] as number) >= 0) || (value.limitMicros as number) > 30000000) throw Error('Invalid budget status');
  return value as OperatingBudget;
}
const exceptions = (v: unknown) => Array.isArray(v) && v.every(e => record(e) && ['task','agent'].includes(String(e.scope))
  && label(e.id) && selection(e.selection) && label(e.reason) && label(e.authorizedBy));
function configuration(value: unknown): Configuration | null {
  if (value === null) return null;
  if (!record(value) || value.contractVersion !== '1.0' || value.fallback !== 'none' || !label(value.revision)
    || !label(value.activeProfile) || !record(value.profiles) || !Object.hasOwn(value.profiles, value.activeProfile)
    || !Object.values(value.profiles).every(tasks => record(tasks) && Object.keys(tasks).length > 0 && Object.values(tasks).every(selection))
    || !exceptions(value.exceptions)) throw Error('Invalid configuration response');
  return value as unknown as Configuration;
}
function preview(value: unknown, revision: string, profile?: string): Preview {
  if (!record(value) || !label(value.previewId) || value.revision !== revision || !label(value.activeProfile)
    || (profile !== undefined && value.activeProfile !== profile) || !(value.previousRevision === null || label(value.previousRevision))
    || !Number.isSafeInteger(value.expiresAt) || (value.expiresAt as number) <= Date.now()
    || !Array.isArray(value.assignments) || !value.assignments.every(row => record(row) && label(row.profile)
      && label(row.taskType) && (row.agentId === null || label(row.agentId)) && label(row.providerId) && label(row.model))
    || !exceptions(value.exceptions)) throw Error('Invalid preview response');
  return value as unknown as Preview;
}

export function useConfigurationPanel(userId: string | null | undefined, email: string | null | undefined, status: string, proposal?: Proposal) {
  const scope = useMemo(() => ({ active: true, state: initial(), readSequence: 0, read: null as Flight | null, command: null as Flight | null }), [userId,email,status]);
  const active = useRef(scope); active.current = scope;
  const [store, setStore] = useState(() => ({ scope, state: scope.state }));
  const current = useCallback(() => active.current === scope && scope.active && status === 'authenticated' && !!userId && !!email, [scope,status,userId,email]);
  const update = useCallback((fn: (v: ReturnType<typeof initial>) => ReturnType<typeof initial>) => {
    if (!current()) return;
    scope.state = fn(scope.state); setStore({ scope, state: scope.state });
  }, [scope,current]);
  const retireRead = useCallback(() => { ++scope.readSequence; scope.read?.waiting.cancel(); }, [scope]);
  const read = useCallback(async (force = false) => {
    if (!current() || scope.command) return;
    if (!force && scope.read) return scope.read.promise;
    retireRead(); const sequence = scope.readSequence;
    const flight: Flight = { waiting: createClientReadWait(), promise: null }; scope.read = flight;
    const valid = () => current() && scope.readSequence === sequence;
    update(v => ({ ...v, readBusy: true, error: '' }));
    flight.promise = (async () => {
      try {
        const response = await flight.waiting.wait(fetch(endpoint, { cache: 'no-store', signal: flight.waiting.signal }));
        if (!valid()) return;
        if (!response.ok) throw Error('Configuration unavailable');
        const body: unknown = await flight.waiting.wait(response.json());
        if (!valid()) return;
        if (!record(body) || !Object.hasOwn(body, 'configuration')) throw Error('Invalid configuration response');
        const value = configuration(body.configuration);
        const options = providerOptions(body.providerOptions), budget = operatingBudget(body.operatingBudget);
        if (body.previousRevision !== undefined && body.previousRevision !== null && !label(body.previousRevision)) throw Error('Invalid prior revision');
        const preselect = proposal && value?.revision === proposal.revision
          && options?.tasks.find(task => task.task === proposal.task)?.providers.includes(proposal.providerId) ? proposal : undefined;
        update(v => ({ ...v, configuration: value, providerOptions: options, operatingBudget: budget,
          ...(!v.loaded && preselect ? { changeScope: preselect.task, providerId: preselect.providerId, useProposal: true }
            : v.useProposal && !preselect ? { changeScope: 'web', providerId: 'anthropic', useProposal: false } : {}),
          previousRevision: body.previousRevision === undefined ? v.previousRevision : body.previousRevision as string | null,
          loaded: true, profile: v.preview || v.attempt ? v.profile : value?.activeProfile ?? '',
          checked: !!v.attempt, message: v.attempt ? (value?.revision === v.attempt.revision
            ? 'El servidor muestra el perfil solicitado. La petición original sigue sin acuse.'
            : 'Estado consultado. La petición original sigue sin acuse; la consulta no la cancela.') : proposal && !preselect && (!v.loaded || v.useProposal) ? 'La propuesta ya no corresponde a la revisión activa.' : v.message }));
      } catch {
        if (valid()) update(v => ({ ...v, error: 'No se pudo consultar la configuración. Puedes volver a consultar el estado.' }));
      } finally {
        flight.waiting.finish(); if (scope.read === flight) scope.read = null;
        if (valid()) update(v => ({ ...v, readBusy: false }));
      }
    })();
    return flight.promise;
  }, [scope,current,retireRead,update,proposal]);

  const run = useCallback(async (body: object, decode: (value: unknown) => void, activating = false, commandEndpoint = endpoint, failureMessage?: string) => {
    if (!current()) return;
    if (scope.command) return scope.command.promise;
    retireRead(); update(v => ({ ...v, readBusy: false, commandBusy: true, error: '' }));
    const flight: Flight = { waiting: createClientReadWait(), promise: null }; scope.command = flight;
    let acknowledged = false;
    flight.promise = (async () => {
      try {
        const response = await flight.waiting.wait(fetch(commandEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body), signal: flight.waiting.signal }));
        if (!current()) return;
        const value: unknown = await flight.waiting.wait(response.json());
        if (!current()) return;
        if (!response.ok) throw Error('Command unavailable');
        decode(value); acknowledged = activating;
      } catch {
        if (current()) update(v => ({ ...v, error: failureMessage ?? (activating ? uncertain : 'No se pudo previsualizar el cambio. Revisa el estado antes de repetirlo.') }));
      } finally {
        flight.waiting.finish(); if (scope.command === flight) scope.command = null;
        if (current()) update(v => ({ ...v, commandBusy: false }));
      }
      // A confirmed acknowledgement is independent of the following read.
      if (acknowledged && current()) await read(true);
    })();
    return flight.promise;
  }, [scope,current,retireRead,update,read]);

  const prepare = useCallback(async (rollback = false) => {
    if (!current()) return;
    if (scope.command) return scope.command.promise;
    const v = scope.state;
    if (scope.read || v.attempt || !v.configuration || !v.reason.trim() || (rollback && !v.previousRevision)
      || (!rollback && !v.providerOptions && (v.profile === v.configuration.activeProfile || !Object.hasOwn(v.configuration.profiles, v.profile)))) return;
    if (!rollback && v.providerOptions && v.changeScope !== 'web' && !v.providerOptions.tasks.find(t => t.task === v.changeScope)?.providers.includes(v.providerId)) return;
    const candidate = { ...v.configuration, revision: crypto.randomUUID(), activeProfile: v.profile };
    const selected = !rollback && v.useProposal && proposal?.revision === v.configuration.revision ? proposal : undefined;
    if (v.useProposal && !rollback && !selected) return;
    if (selected) {
      candidate.exceptions = candidate.exceptions.filter(ex => ex.scope !== 'task' || ex.id !== selected.task);
      candidate.exceptions.push({ scope: 'task', id: selected.task, selection: { providerId: selected.providerId, model: selected.model },
        reason: v.reason, authorizedBy: 'preview' });
    }
    const revision = rollback ? v.previousRevision! : candidate.revision;
    update(s => ({ ...s, preview: null, message: '' }));
    const body = rollback ? { action: 'rollback', revision, reason: v.reason } : v.providerOptions && !selected
      ? {action:'provider',scope:v.changeScope,providerId:v.providerId,reason:v.reason,revision,expectedRevision:v.configuration.revision}
      : { action: 'preview', configuration: candidate, reason: v.reason };
    return run(body, value => {
      const expectedProfile = v.providerOptions ? v.changeScope === 'web' ? v.providerId === openaiProviderId ? 'web OpenAI' : 'web Claude' : v.configuration!.activeProfile : candidate.activeProfile;
      const result = preview(value, revision, rollback ? undefined : expectedProfile);
      if (selected && (result.previousRevision !== selected.revision || !result.assignments.some(row =>
        row.profile === result.activeProfile && row.taskType === selected.task && row.agentId === null &&
        row.providerId === selected.providerId && row.model === selected.model))) throw Error('Proposal changed');
      update(s => ({ ...s, preview: result, checked: false }));
    });
  }, [scope,current,update,run,proposal]);
  const activate = useCallback(async () => {
    if (!current()) return;
    if (scope.command) return scope.command.promise;
    const v = scope.state, original = v.preview;
    if (scope.read || !original || original.expiresAt <= Date.now() || (v.attempt && !v.checked)) return;
    // Only this original server-issued preview permits an explicit retry, within its original expiry.
    update(s => ({ ...s, attempt: original, checked: false, message: 'Activación pendiente de confirmación.' }));
    return run({ action: 'activate', previewId: original.previewId }, value => {
      if (!record(value) || value.revision !== original.revision || (value.alreadyActive !== undefined && typeof value.alreadyActive !== 'boolean')) throw Error('Invalid activation acknowledgement');
      update(s => ({ ...s, previousRevision: original.previousRevision, preview: null, attempt: null, checked: false,
        message: 'Perfil activado. Las tareas que ya estaban en curso conservan su configuración.' }));
    }, true);
  }, [scope,current,update,run]);

  const createObservations = useCallback(async () => {
    if (!current() || scope.command || scope.read || !scope.state.configuration || scope.state.observationStarted) return;
    // Mark before dispatch. A deadline, missing acknowledgement or refresh never permits another bundle.
    update(v => ({ ...v, observationStarted: true, message: 'Creación de comprobaciones pendiente de confirmación.' }));
    return run({ action: 'create' }, value => {
      if (!record(value) || Object.keys(value).join() !== 'requests' || !Array.isArray(value.requests) || value.requests.length !== 5
        || !value.requests.every(row => record(row) && Object.keys(row).sort().join() === 'requestId,state'
          && typeof row.requestId === 'string' && /^obs_[A-Za-z0-9_-]{16,96}$/.test(row.requestId) && row.state === 'pending')) throw Error('Invalid observation acknowledgement');
      const ids = value.requests.map(row => row.requestId as string);
      if (new Set(ids).size !== 5) throw Error('Ambiguous observation acknowledgement');
      update(v => ({ ...v, observationRequestIds: ids, message: 'Comprobaciones creadas. El agente aún debe completarlas.' }));
    }, false, '/api/admin/ai-observations', 'No se pudo confirmar la creación de las comprobaciones. No repitas la solicitud ni recargues para crear otra; conserva la incertidumbre y revisa la petición original.');
  }, [scope,current,update,run]);

  useEffect(() => {
    scope.active = true; void read();
    return () => {
      scope.active = false;
      // Strict Mode reuses the original flight; real retirement never grants cancellation or retry authority.
      void Promise.resolve().then(() => { if (!scope.active || active.current !== scope) { scope.read?.waiting.cancel(); scope.command?.waiting.cancel(); } });
    };
  }, [scope,read]);
  const view = store.scope === scope && current() ? store.state : initial();
  useEffect(() => {
    const original = view.preview; if (!original) return;
    const timer = setTimeout(() => update(v => v.preview !== original ? v : ({ ...v, preview: null,
      message: v.attempt ? 'La previsualización ha caducado y la petición original sigue sin acuse. Consulta el estado; no puede repetirse con un permiso caducado.'
        : 'La previsualización ha caducado. Revisa el cambio de nuevo.' })), Math.max(0, original.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [view.preview,update]);
  const busy = view.readBusy || view.commandBusy || status === 'loading' || (current() && !view.loaded && !view.error);
  const edit = (field: 'profile' | 'reason' | 'changeScope' | 'providerId', value: string) => { if (current() && !scope.read && !scope.command && !scope.state.attempt) update(v => ({ ...v, [field]: value, ...(field === 'changeScope' || field === 'providerId' ? { useProposal: false } : {}), preview: null })); };
  return { ...view, busy, proposedModel: view.useProposal ? proposal?.model : undefined, error: view.error || (status === 'unauthenticated' || (status === 'authenticated' && (!userId || !email)) ? 'Necesitas una sesión administrativa para consultar el estado.' : ''),
    refresh: () => read(true), prepare, activate, createObservations, setProfile: (value: string) => edit('profile', value), setReason: (value: string) => edit('reason', value),
    setChangeScope: (value:string) => edit('changeScope',value), setProviderId: (value:string) => edit('providerId',value) };
}
