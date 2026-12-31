# MonsterTheCarWorld — Interactive Automotive Customization & Showroom Management Platform

**Mrunal Shah · Build with Codex One-Month Challenge · Local evaluation candidate**

![Customer homepage with a concept coupe under a studio light](docs/submission/screenshots/home.jpg)

A driver wants to see the difference an upgrade makes. A sales lead needs to explain the price. A workshop needs to know who promised what. MonsterTheCarWorld connects those decisions through a vehicle configuration, work order, invoice and verified feedback.

[Run locally](docs/submission/RELEASE_GUIDE.md) · [Feature status](docs/submission/FEATURE_STATUS.md) · [Tests](docs/submission/TEST_REPORT.md) · [Architecture](docs/submission/ARCHITECTURE.md) · [Evidence](docs/submission/CODEX_USAGE_REPORT.md)

## What to try

1. Open **Showroom**. Pick a model and variant, select an accessory and change quantity. Rotate, expand and compare the preview. Confirm the estimate before ordering.
2. As authorized staff, select a customer and record the work. Keep the lead while assigning individual workers. Review stock, invoices and payments.
3. As an invited customer, open **My account**. Review vehicles, billing and completed work. One or two stars stay internal. Eligible reviews require explicit publication.
4. Enable optional workflows to explore referral commissions, tasks, notifications and quotation consent. External delivery is simulated.

### Why these workflows exist

Mrunal demonstrated the project at a showroom. Representatives raised questions about referral credit, multiple installers on a single job and when to notify customers. That led to separate partner records, a retained job lead, per-worker tasks and consent controls for quotations. No commercial deployment or adoption is claimed.

| Customer configuration | Operations |
|---|---|
| ![Configurator with accessory controls](docs/submission/screenshots/spin.jpg) | ![Workshop jobs with synthetic data](docs/submission/screenshots/jobs.jpg) |

Screenshots show real application code with example or intercepted data. The homepage wheel is a procedural Three.js object. Vehicle rotation uses model imagery and accessory overlays. The example visuals do not certify physical fitment.

## Architecture

```mermaid
flowchart LR
    Browser --> Next[Next.js]
    Next --> GW[NestJS gateway]
    GW --> ID[Identity and operations]
    GW --> CAT[Catalogue]
    GW --> INV[Inventory]
    ID --> PG[(PostgreSQL)]
    CAT --> PG
    INV --> PG
    PG --> Worker
    Worker <--> R[(Redis and BullMQ)]
```

TypeScript monorepo using pnpm and Turbo. Next.js and React render customer and internal views. Services use NestJS, pg, Zod and scoped transactions. Prisma manages migrations. The worker handles background processing.

| Path | Responsibility |
|---|---|
| apps/web | Homepage, showroom, accounts and dashboards |
| apps/gateway, identity, catalogue, inventory, worker | API boundary, business operations, products, stock and background processing |
| apps/api | Legacy composition and integration checks |
| packages/db, validation, contracts, runtime, ui | Schema, money and input rules, service contracts and shared code |
| infrastructure, tests, docs | Local provisioning, verification, decisions and evidence |

## Getting started

Use Node 26.13.1, pnpm 10.24.0, Docker Compose v2 and a POSIX shell. Install Chrome for browser verification. Use a fresh checkout and a new, empty local database. Do not run setup against an existing installation. Use the release archive root. The current public feature branch is the earlier baseline and lacks the candidate's generator and test corrections.

```sh
export COMPOSE_PROJECT_NAME=cs360demo
node infrastructure/docker/local-env.mjs
pnpm install --frozen-lockfile
docker compose up -d --wait postgres redis
pnpm migrate
pnpm services
sh packages/db/provision.sh
pnpm generate
pnpm seed
pnpm build
```

Use the same project name in every shell. The generator writes local secrets from [.env.example](.env.example). Service provisioning generates separate credentials. The synthetic seed creates North and South organizations. Read the local .env.seed privately for sales@north.example and owner@north.example. The owner needs a TOTP authenticator. Customers register by invitation. Never commit local credentials.

Start the [three processes](docs/submission/RELEASE_GUIDE.md#start-the-built-application) or run `pnpm dev` for development. Open [localhost](http://localhost:3000). See the [API guide](docs/submission/ARCHITECTURE.md). Interactive documentation is disabled by default. The guide covers environment variables, demo catalogue setup, feature switches and recovery.

## Verification

With only the isolated PostgreSQL and Redis dependencies running and setup complete, use a disposable test database. Avoid rerunning the same MFA test within 30 seconds.

```sh
pnpm lint --diagnostic-level=warn
pnpm typecheck
pnpm test --no-cache
pnpm build
pnpm infra
pnpm isolation
pnpm e2e
```

See [test outcomes and prerequisites](docs/submission/TEST_REPORT.md). The Actions workflow runs on pull requests or manual dispatch. Local passes do not establish a hosted CI result.

## Codex collaboration

Mrunal defined the product, reviewed proposals, visited the showroom, chose trade-offs and approved milestones. Codex explored the repository, implemented changes, ran commands and investigated failures. The [timeline](docs/submission/DEVELOPMENT_TIMELINE.md) and [usage report](docs/submission/CODEX_USAGE_REPORT.md) cover Understand, Plan, Build, Test, Review, Document, Ship and Automate. See [AGENTS.md](AGENTS.md) for approval boundaries.

## Limits, release and roadmap

This is a local demonstration. Service processes share PostgreSQL. Optional alerts can be lost on an event-write failure. Messaging does not deliver production SMS or WhatsApp. Payroll, full accounting, production delivery, licensed model assets and load testing remain future work. See [deployment and rollback](docs/submission/RELEASE_GUIDE.md), [security](SECURITY.md) and [contributing](CONTRIBUTING.md).

## Rights and acknowledgments

No project-wide software license has been granted in this checkout. Ask the owner before redistribution or reuse. The [bundled Three.js license](apps/web/public/generated/three-LICENSE.txt) applies to that dependency. Vehicle names belong to their respective holders. See the [asset review](docs/submission/SECURITY_AUDIT.md). Built with Codex by Mrunal Shah.
