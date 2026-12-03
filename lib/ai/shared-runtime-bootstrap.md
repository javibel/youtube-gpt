# Shared web runtime composition

`installSharedRuntime` is an opt-in, server-only composition of the existing
configuration service and Messages task runtime. The guarded local fixture and
the explicitly registered operational owner use this entry instead of independently
installing their registry, factory and administrative service.

The caller must supply original adapter objects with execution functions and
explicit models, credential references, transports and pricing. Metadata alone
cannot construct an adapter. The existing Anthropic/OpenAI adapter modules keep
their translation, bounded preflight and usage accounting; this layer supplies
no SDK, credential, model, tariff, transport or fallback defaults. Declarations
and function references are captured before the first asynchronous read.

One private registry serves configuration validation and task admission. Every
profile must cover the entire supplied global task catalog, including base
assignments and exceptions. Reader, activator and executor capabilities retain
separate roles. Bounded preparation checks native role/endpoint/ACL observations,
immutable configuration, runtime compatibility and every explicitly bound budget.
These checks remain fatal, including database failures and the unchanged native
operating-budget guards. A grant is checked again for
each task; catalog capabilities cannot be removed by a caller. Preparation only
reads. Execution policies and budgets cover the web's own AI tasks only; agent
and coding declarations can be validated without granting web execution.
It cannot publish a configuration or execute a model. Operating-budget recovery
can release only expired, undispatched reservations under the existing protocol.

The operational deployment owner supplies new native pools for the three
dedicated roles and an original secret reader. Trusted host bootstrap code must
register it with `provideOperationalWebDeployment`. Next instrumentation captures
the host; `waitForOperationalWebRuntime` prepares and installs AI when a task or
configuration request first needs it. The environment flag alone
is insufficient. The protected fixture and operational branch cannot coexist.
Closing pool ownership is not evidence of completed provider requests; the host
must first seal request ingress and observe native request draining. Uncertain
executions and retained budgets require genuine reconciliation, never replay.

After fatal checks and bounded provider observations, one immutable global property publishes both the native
admin-session service and task factory atomically. Duplicate server bundles
retain the original promise and service preview map. An existing standalone
installation is preserved; a conflicting or failed shared preparation installs
neither half. Cancellation, deadline, late results and replacement metadata
cannot renew it. The fixture also checks its original lifecycle immediately
before publication and tracks the preparation while draining resources.

## Provider availability

Every profile, base assignment and task/agent exception receives static catalog,
capability and runtime validation. Only funded web assignments of the active
profile are observed. Inactive profiles and unfunded assignments do not require
model metadata or credentials. The administrative startup validator explicitly
reports those deferred observations as unobserved, never as successful evidence.
The shared readiness `providers` array holds independent availability results;
`modelMetadata` contains actual successful observations only. `providerIds` lists
selected providers and does not mean that all of them are available.

Each selected provider gets one observation window for all its effective models
and its credential. Providers run concurrently. The window is at most 5 seconds
and half the remaining shared startup deadline (minimum 1 millisecond), preserving
time for final immutable revision checks. Timeouts abort that provider's signal.
A failed observation marks the whole provider unavailable for this instance's
lifetime. There is no admission retry, background retry or fallback. Late results
cannot reopen it. External cancellation and global storage/startup deadlines still
reject installation. Native owners retain their original draining responsibilities.

Admission consults that private unavailable set using the pinned effective
snapshot inside the existing store transaction, before provider preflight or any
reservation. It throws `ContractError` with code `provider_unavailable` and
`retryable: false`. The existing admission restriction also applies at replay and
dispatch claim; read-only retrieval remains available. Other providers use their
normal execution and accounting path. Startup and denied admission log only
`[ai-runtime] {providerId, stage, code}`.

Configuration read/validate/preview/activate remain available in a degraded
instance. Service validation compares agent assignments against its own active
reader; unchanged agent assignments use the existing exemption. Changed agent
assignments retain their observation requirements. Candidate active web model
and credential checks are mandatory at both preview and activation, including
rollback. A dormant provider can be selected after these checks; a provider that
failed this instance's startup stays blocked here even if later panel checks
succeed. New instances evaluate it again. The preview map is still per instance.

## Other startup dependencies

The release uses the shared bootstrap, not the standalone OpenAI bootstrap.
The standalone administrative/OpenAI bootstraps retain their strict behavior.
Instrumentation still depends on valid local host/binding configuration: missing
required native credentials, invalid release declarations or signing identity
configuration are not external provider outages and remain fatal. The optional
OpenAI credential rule is unchanged. The health endpoint is only liveness and
does not certify provider readiness or availability.

The current preserved release declares Ideogram as a catalog-only provider with
an unfunded image task. It performs no Ideogram startup probe and gains no image
execution authority from this change. A separate composition with an explicitly
funded, executable image adapter uses the same provider isolation. No active
assignments, release JSON, prices, pool limits or observation pins change.

The checked-in Vercel schedules remain morning, evening, snapshots, trends and
lifecycle-emails. AI steps such as daily tips/ideas and social text use the task
gate and therefore this isolation; unrelated data/email steps do not acquire a
new AI dependency. Existing cron authorization and retirement rules are unchanged.
The observer channel keeps its original signatures, expiry and revision binding;
changing the active revision still does not make an old pinned observation valid.

The SQL contract exercises both original adapter modules with closed transports,
a mixed profile, a profile change, pinned run revisions and settled accounting
under the three native PostgreSQL roles. Its one owned transaction is rolled
back; it does not claim durable operational acceptance. Synthetic adapter
metadata, zero-cost fixtures and availability callbacks do not establish real
model access, tariffs, TLS, quality, authorization or consent. Operational
storage, authentication, provider transports/catalogs/tariffs and acceptance
still require their own authorized composition. Coding/agent executors remain
outside this web Messages entry.
