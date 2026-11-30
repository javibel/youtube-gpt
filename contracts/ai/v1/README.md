# Portable contracts 1.0 — local preparation

This package contains no provider SDK, secret material or business integrations. `core.cjs` supplies an extensible registry and AI request/result validation. `coding.cjs` defines the separate coding executor. Only simulated adapters are registered by the tests; existing application routes do not import this package yet.

## Configuration and snapshots

Resolution uses an authorized task exception, then an authorized agent exception, then the active profile's explicit task assignment. Ambiguous exceptions, disabled providers, missing models, unsupported executors/capabilities and hidden fallback are rejected. The caller must obtain exception authorization and the agent identity from trusted control configuration, never from model output or user-supplied documents.

Each call receives a frozen request and configuration snapshot. Deadline expiry aborts the adapter signal, preserves unknown consumption, and never retries automatically. Cancellation before dispatch prevents adapter invocation. A provider adapter must actually honor the signal; the core cannot stop a remote operation that ignores cancellation.

Results preserve incomplete/refused/cancelled states, provenance, source references and separate input/output/cache/tool usage. Unknown metrics remain null. Errors expose safe category messages. Unexpected adapter rejection is uncertain and non-retryable. Error policy metadata is not an automatic retry loop.

## Structured output

Six Draft 7 schemas describe interchange structure. The runtime additionally checks cross-field capabilities, permissions, usage currency and tariff provenance. The task output schema subset supports object/array/scalar types, explicit properties, required fields, boolean additionalProperties, item schemas, scalar enums and basic bounds. Unsupported keywords are rejected rather than silently ignored. This is deliberately not a general-purpose implementation of every JSON Schema keyword.

Regenerate the schema files with `node contracts/ai/v1/build-schemas.cjs`, then refresh the synchronization manifest. The TypeScript declarations accompany the CommonJS modules. Core tests are executable using Node without provider dependencies.

## Durable control in the test database

`control-store.cjs` accepts a trusted, role-bound transaction adapter; it never creates a connection. `control-test.sql` is an additive isolated test schema, not a production migration. The database test validates the exact synthetic database and physical data directory before applying it.

Reader, activator and executor roles are NOLOGIN test roles. Configuration revisions and execution snapshots cannot be rewritten by their runtime roles. Activation checks the expected previous revision. Activation and admission share a transaction advisory lock. Admission reads the active revision, records its snapshot and reserves budget in the same transaction. Repeated operation identities reuse the existing run; changed input is rejected.

The reader-only `metrics({from,to})` method aggregates admitted runs by pinned provider, revision, task type, optional agent identity and budget currency. It never adds micro-costs from different currencies. It returns run outcomes, settled cost (`knownCostMicros`), held reservations, separately reported cost on uncertain reservations, the count of held runs without a reported cost, and the number and p95 of finished-run latency samples for the selected UTC interval. Reported unsettled cost is evidence to investigate, not settled spend: an overrun retains its reservation and blocks its budget. A p95 from very few samples is not a reliable comparison. Micro-cost totals are decimal strings to retain bigint precision. It does not return prompts, results or principals. Unsettled reservations must not be presented as zero-cost executions. The additive `agent_id` column is for this isolated test ledger; historical rows without it remain grouped under `null`.

The application caller must generate globally scoped request/idempotency identities and bind budget groups and runtime roles to authenticated business context. These must never be accepted unchecked from model output. No public control endpoint is implemented here.

Unknown cost retains the reservation. Known cost releases the unused portion once. An overrun blocks further admissions for that budget; unblocking requires an explicit reconciliation procedure, not an automatic retry. There is no claim that a post-call ledger can prevent a provider exceeding a request limit: real adapters must perform conservative preflight estimates and enforce provider limits before dispatch.

## Coding boundary

`task-runner.cjs` composes durable admission, execution of the pinned adapter and reconciliation. Admission time counts against the deadline. Existing operations return a run reference without dispatching again; the caller retrieves business output from its own history. If reconciliation fails after dispatch, the error is uncertain and never triggers another provider call. Raw registry methods are conformance primitives and do not reserve budgets themselves.
For a fresh admission, the runner checks that its receipt names the requested run and includes a snapshot before dispatch. An inconsistent receipt remains uncertain and cannot authorize an adapter call.

Coding jobs name a registered repository, base revision, explicit relative file scope, permission flags and exact command argument vectors. Deployments, communications and direct operational commands are disabled during local preparation. Results outside the allowed file/command scope are rejected. Partial work can preserve a portable checkpoint without becoming a completed actionable result.

The simulated adapter does not execute commands or edit files. Physical path validation, writer leases, actual CLI permissions, command auditing and trusted command receipts belong to the real coding integration. A declared test receipt does not by itself prove a command ran.

## Status

This is the phase-1 foundation. Business-route adapters, durable dispatch/recovery integration, queued-job handling and real provider comparisons remain separate work. No Anthropic/OpenAI/Codex/Claude operation, deployment or production activation is performed by these tests.

Durable output recovery (2026-09-15): the identified local test schema now stores immutable canonical results in the same transaction as reconciliation. Validated admission replays return a saved result, including incomplete/refused status and unknown cost, without provider execution. Runs interrupted before output persistence remain unresolved and cannot be silently retried. A hashed authenticated principal scope participates in the operation fingerprint; sharing a budget does not permit cross-principal replay. The execution role cannot update/delete saved results. This is still the isolated test schema, not a production migration. Most HTTP/business callers have not yet supplied stable retry identities; output recovery requires the same request/idempotency identity.
# One-shot dispatch claims

`claimDispatch(originalRequest, context)` is an executor-only opt-in boundary
before external dispatch. It rechecks the original admission fingerprint,
request identity, principal/budget context, active reservation, unblocked budget
and remaining deadline. The context includes a SHA-256 of the trusted dispatch
binding, not prompts or credentials. The digest and timestamp are stored once
on the existing run; no parallel reservation or approval table is introduced.

Concurrent claims serialize with reconciliation. A fresh store instance, changed
digest or lost commit acknowledgement cannot authorize a second claim. The SQL
trigger rejects clearing/replacing the recorded marker. Unknown dispatch must
be reconciled, never retried automatically. A claim reserves the right to send;
it is not evidence that a provider actually received the request. Failure after
claiming can conservatively leave a consumed claim without any provider call.

Operating web stores opt into `requireDispatchClaim`: admission persists a
versioned deadline in `runs.usage.reservationLease` and `task-runner.run` claims
dispatch before executing. `releaseExpiredUndispatched({budgetId})` settles at
zero only expired versioned leases without a dispatch receipt or saved result.
It locks reservations before runs, skips busy rows, and commits up to 100 rows
per call. Web readiness and each authorized task invoke it before headroom
checks. Normal reconciliation replaces the temporary lease with usage evidence.
Legacy NULL dispatch receipts, dispatched timeouts and unknown costs are never
proof of free execution; these holds require original provider cost evidence.

`task-runner.runClaimed` is the opt-in execution path for a request admitted
before it was queued. It uses `claimDispatch` to recover the pinned snapshot
and remaining deadline, then runs that snapshot and reconciles the result.
It never creates a new admission. A failed or ambiguous claim cannot reach the
adapter, and a completed retry uses the normal `run` replay path to read the
stored result. The caller must supply a trusted dispatch digest bound to its
deferred execution. A waiting task that has **not** been admitted still uses
normal `run` at start, so it selects the profile active then. The runner also
checks that the claim receipt names the requested run and dispatch digest,
and subtracts claim acknowledgement time from the remaining deadline. Tests use
only the identified synthetic PostgreSQL schema.

Coding results may include an optional string `answer` for explanations and diagnoses. Existing receipts without it remain valid. It does not assert tests, edits or execution; those remain in their separate structured fields.

## Explicit operational control storage

RoleBoundDatabase.controlSchema selects exactly ytv_ai_test_v1 (legacy isolated default) or ytv_ai_v1. An operational capability must select the latter explicitly; SQL parameters are never rewritten. The inert control-operational.sql creates a fresh, separate schema and three roles with restricted control-schema grants, no passwords and no active configuration. Existing database-wide PUBLIC grants are not changed. It deliberately fails on existing resources instead of adopting old authority. postgres-storage.cjs requires original native connect functions, verified TLS, exact database/session roles, no memberships or elevated role flags, and preserves uncertainty after lost commit acknowledgements. This is preparation code, not production activation permission.

postgres-connections.cjs owns new native pools supplied by trusted deployment code. It captures an original secret-reader function and pool constructor, fixes the role names, database target and verified TLS policy, and probes native sessions before returning connection functions. The web receives reader, activator and executor connections; the agent receives reader and executor only. Construction performs no I/O. Failed or cancelled original preparations cannot be renewed; late credentials cannot create replacement pools. Pool closure reports its native acknowledgement without recovering executions or clearing retained budgets.
# Approved operating model pool

Native operational preparation requires an explicit `OperatingBudgetPolicy` and
one shared `ytv-operating-models:YYYY-MM` pool for every Anthropic/OpenAI task,
across all profiles and agent exceptions. Other providers retain separately
approved pools. No provider, model, price, credential or authorization is inferred.

Preparation reads the current Madrid month, exact reviewed trigger function
bodies, enabled trigger attachments and the native budget status through the
original role-bound PostgreSQL connection. Missing, replaced, disabled or foreign
period guards deny readiness. This read neither creates a budget nor activates
configuration; original per-task authorization, reservations and dispatch checks
remain mandatory. The approved cap is 30 USD/calendar month and 3 USD/day, with a
24 USD observation threshold. Native admission accounts retained uncertain holds.



### Adapter-sized reservations (web)

An optional provider `prepare` capability returns a bounded reservation amount and
an execution closure. Admission resolves replay first, pins the selected snapshot,
then obtains the quote under its existing transaction/head lock before reserving.
Only token counting is permitted during preparation; generation follows committed
admission and the one-shot dispatch claim. The opaque in-process receipt binds the
request, snapshot and run, allows only a shorter remaining deadline, and is consumed
once. Adapters without this capability retain their existing admission behavior.
The native Anthropic web owner reuses its counted/context quote without recounting.

The policy ceiling stays separate from reservation size so retries keep the same
fingerprint. Monthly/daily SQL guards and limits are unchanged. Older operations
whose fingerprints used a narrowed ceiling may fail replay closed; no historical
operation is rewritten or re-executed. The December pool starts with this policy.
A crash loses the in-process receipt: it never authorizes an automatic redispatch.

For this native owner only, cancellation/deadline after admission with no usage
settles the quoted amount as **estimated**, with a `quote-interruption-v1` price
suffix. This is conservative accounting, not proof of provider billing or remote
cancellation; counted quotes for tool responses are estimates, not guaranteed caps.
Known non-dispatch remains exact zero. Completed usage uses the pinned tariff or a
`measured-token-upper-bound-v1` charge based on measured tokens, worst cache TTL,
and permitted searches where counts are missing. Incompatible billing modes,
unknown fees, incomplete cache counters on cache-enabled requests, invalid usage
and over-reservation costs still fail closed under the existing SQL guards.

Changes to these public contracts are delivered in this web copy only; installing
them and equivalent provider preparation/pricing in the separate agent runtime is
a distinct integration. Web catalog entries for `agent.blog.*` do not execute there.
