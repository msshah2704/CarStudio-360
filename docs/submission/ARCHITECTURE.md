# MonsterTheCarWorld | Runtime and data

[M0](../M0.md) records design intent. [M1](../M1.md), [M2](../M2.md), [M2.5](../M2.5.md) and [M2.6](../M2.6.md) distinguish implementation and local QA. The [isolation decision](../decisions/0025-isolation.md) explains why service failures are bounded.

```mermaid
flowchart TB
 UI[Browser and Next.js 3000] -->|same origin /api/v1| GW[Gateway 3100]
 GW -->|session and operations| ID[Identity 3101]
 GW -->|separate channel| RV[Review handlers inside identity]
 GW --> C[Catalogue 3102]
 GW --> I[Inventory 3103]
 ID --> DB[(PostgreSQL 17)]
 RV --> DB
 C --> DB
 I --> DB
 DB -->|outbox and delivery rows| W[Worker 3104]
 W <--> R[(Redis 7 and BullMQ)]
```

Separate service keys, database roles, transaction scope and request channels limit the impact of individual failures. Reviews and showroom operations share identity's process. A PostgreSQL outage or an identity crash can affect multiple areas. Inventory degradation must not hide the catalogue. Optional event writes use a savepoint and may lose an alert on rollback.

## API guide

Use the same-origin web client. apps/web/app/studio-api.ts adds X-Studio on mutations. Respect the configured origin, session cookie and CSRF controls. The gateway allowlist in apps/gateway/main.ts and validators in packages/validation are authoritative. The local /docs page is disabled by default. It requires a loopback development gateway and LOCAL_API_DOCS=1. Do not assume the catch-all handler documents every payload.

| /api/v1 group | Method and purpose | Access |
|---|---|---|
| me, auth/login, auth/customer, auth/register, auth/logout | GET me, POST authentication commands | Session and invitation checks |
| cms/public, reviews/public, reviews/home | GET public content | Published subset |
| studio, catalogue, inventory | GET selection or scoped records, POST catalogue and inventory commands | Fit and permission checks |
| staff/orders, operations, operations/document | POST work orders and document requests, GET/POST operations | Branch and action checks |
| customer/details, customer/invoices | GET profile and bills | Customer ownership |
| reviews, reviews/placement, reviews/media | GET/POST reviews, POST placement and media retrieval | Author, assigned staff or permitted admin |
| showroom/partners, referrals, quotes, tasks, inbox, settings, features | GET under showroom/, POST commands to showroom | Flags, permissions and record scope |
| cms, branding, accounts, audit | GET and authorized commands as allowlisted | Administrative permissions |

## Data flow

```mermaid
flowchart LR
 Vehicle --> Configuration --> Estimate
 Estimate --> Order --> Job --> Invoice
 Job --> Lead
 Job --> Workers --> Tasks
 Invoice --> Payments
 Invoice --> Feedback --> Moderation
 Order --> Referral --> Commission
 Quote --> Consent --> Queue
```

This is a conceptual journey. A preview is transient, an estimate is not a completed order and optional quotations are independent records. An assigned worker can finish a task without closing the job. Review eligibility depends on ownership and completed work. Only eligible approved content can enter public feeds.

## Database map

SQL migrations under packages/db/migrations are the source of schema history. 0001–0005 establish identity, catalogue, stock review and service boundaries. 0006–0009 cover portal access and local ownership. 0010–0013 introduce workshop, vehicle directory, operations and account management. 0014 links moderated reviews. 0015 adds job workers. 0016 adds showroom operations. Inspect packages/db/runtime.sql for local grants and packages/runtime/index.ts for request and database context. PostgreSQL RLS and service-level checks complement one another.

The browser cannot authorize itself. Owner and administrator permissions differ from staff memberships. Inventory and sales users see actions granted by their roles. Customers see their own records. Seed roles include Accountant and HR, which does not establish full accounting or HR products.
