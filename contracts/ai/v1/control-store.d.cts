import type { PreparedReservation, Registry, Configuration, AiRequest, CodingRequest, Snapshot, Usage, Status, Result } from './core.cjs';
export interface Transaction { query(sql: string, parameters?: unknown[]): Promise<Record<string, unknown>[]> }
export type ControlSchema = 'ytv_ai_test_v1' | 'ytv_ai_v1';
export interface RoleBoundDatabase {
  controlSchema?: ControlSchema;
  role: 'reader' | 'activator' | 'executor';
  transaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T>;
  transactionOriginal?<T>(work:(transaction:Transaction)=>Promise<T>,options?:{signal?:AbortSignal}):Readonly<{result:Promise<T>;settled:Promise<void>}>;
}
export interface Admission { runId: string; snapshot: Readonly<Snapshot>; status: Status | 'running' | 'uncertain'; replay: boolean; requiresDispatchClaim?: boolean; prepared?: PreparedReservation; result?: Readonly<Result>; accounting?: { state: 'settled' | 'uncertain'; replay: boolean } }
export interface MetricGroup { providerId: string; revision: string; taskType: string; agentId: string | null; currency: string; runs: number; completed: number; noncompleted: number; unsettled: number; knownCostMicros: string; retainedMicros: string; reportedUnsettledCostMicros: string; heldWithoutCostCount: number; latencySamples: number; latencyP95Ms: number | null }
export interface ControlStore {
  publish(configuration: Configuration, actor: { actor: string }): Promise<{ revision: string }>;
  activate(revision: string, context: { expectedRevision?: string | null; actor: string; reason: string }): Promise<{ previousRevision: string | null; revision: string }>;
  active(): Promise<Configuration | null>;
  previousRevision(revision: string): Promise<string | null>;
  operatingBudgetStatus(): Promise<{budgetId:string;currency:'USD';limitMicros:number;reservedMicros:number;settledMicros:number;blocked:boolean} | null>;
  bindingOriginal(revision:string,options?:{signal?:AbortSignal}):Readonly<{result:Promise<Readonly<{active:Configuration|null;revision:Configuration|null}>>;settled:Promise<void>}>;
  revision(revision: string): Promise<Configuration | null>;
  metrics(interval: { from: string; to: string }): Promise<ReadonlyArray<Readonly<MetricGroup>>>;
  admit(request: AiRequest | CodingRequest, context: { runId: string; budgetId: string; agentId?: string; principalId?: string; executor?: 'ai' | 'coding'; signal?: AbortSignal }): Promise<Admission>;
  retrieve(request: AiRequest, context: { runId: string; budgetId: string; agentId?: string; principalId: string; executor?: 'ai' }): Promise<Admission | null>;
  claimDispatch(request: AiRequest | CodingRequest, context: { runId: string; budgetId: string; agentId?: string; principalId?: string; executor?: 'ai' | 'coding'; dispatchDigest: string }): Promise<{ runId: string; snapshot: Readonly<Snapshot>; dispatchDigest: string; remainingDeadlineMs: number }>;
  releaseExpiredUndispatched(context: { budgetId: string }): Promise<{ released: number; releasedMicros: number }>;
  reconcile(runId: string, outcome: { status: Status | 'uncertain'; usage?: Partial<Usage>; result?: Readonly<Result> }): Promise<{ state: 'settled' | 'uncertain'; replay?: boolean; retainedMicros?: number }>;
}
export declare function createControlStore(database: RoleBoundDatabase, registry: Registry, restrictions?: {admissionVariant?:Readonly<{id:string;select(config:Configuration,request:AiRequest|CodingRequest,context:{agentId?:string;executor:'ai'|'coding'}):Configuration}>;requireDispatchClaim?:boolean;validateAdmission?(context:Readonly<{taskType:string;snapshot:Readonly<Snapshot>;budgetId:string;executor:'ai'|'coding'}>):true}): Readonly<ControlStore>;
export declare function controlSchemaFor(database: Pick<RoleBoundDatabase,'controlSchema'>): ControlSchema;
export declare function sqlForControlSchema(schema: ControlSchema, sql: string): string;
