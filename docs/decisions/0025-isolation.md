# ADR 0025 · Approved hybrid extraction

Owner authorized M2.5 from 49d0896. Keep that revision as the legacy rollback image source. Do not run the old API alongside the new writers. Preserve /api/auth/login and logout, /api/me, /api/team, /api/roles, /api/audit, GET /api/catalogue including fit and POST save/archive/open/review. Maintain M1 cookie, MFA, CSRF and authorization semantics. The v1 catalogue read omits live inventory. Legacy clients must fail closed if the full joined response cannot be supplied.

Use a shared PostgreSQL cluster and additive schema interfaces over existing rows. Preserve history, constraints, trigger and data. Centralize migrations during transition. Separate runtime users, private HTTP, short session validation, service specific budgets, versioned contracts and durable event processing. Keep Redis out of synchronous business writes. Do not create future services, change financial policy or begin M3.

## Compatibility and follow-up
The legacy API remains in apps/api and is excluded from ordinary dev startup. The inventory guard and SKU view are the only intentional cross-owner business reads in the new writers. Auditing remains transactional. Defer physical table moves until versioned writers and restoration rehearsals permit them. An outbox receipt demonstrates durable transport, not a financial posting or external delivery. Deferred accounting is not enabled. Preserve strong consistency for financial and stock commands as described in M0 until a separately reviewed alternative is authorized.
