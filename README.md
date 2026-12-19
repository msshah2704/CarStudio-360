# CarStudio-360
A full-stack automotive showroom management platform featuring interactive car customization, real-time pricing, inventory management, GST billing, workshop operations, CRM, accounting, HR, payroll, and an integrated website CMS. Built with Next.js, NestJS, TypeScript, and PostgreSQL.

## Local foundation

M0 through M2 approved. See [M2.5 service isolation and rollback](docs/M2.5.md). The description above describes the planned product. See [milestone status](docs/M1.md) and the [approved design baseline](docs/M0.md).

From the existing checkout on this Mac with Docker running

~~~sh
cd /Users/yashcomputers/Developer/CarStudio-360
docker compose up -d --wait postgres redis
pnpm dev
~~~

Open http://localhost:3000 and use sales@north.example with its generated password in the private local .env.seed file. Leave the code blank for Sales. For owner@north.example import the matching base32 secret into a local TOTP authenticator. Never share this file. Stop apps with Ctrl+C and containers with docker compose stop.

### First setup on a fresh checkout only

Use Node 26.13.1, pnpm 10.24.0, Docker Compose and Chrome. Run at repository root on a fresh local database. The environment generator and runtime role setup are one-time steps.

~~~sh
node infrastructure/docker/local-env.mjs
pnpm install --frozen-lockfile
docker compose up -d --wait
pnpm migrate
pnpm services
sh packages/db/provision.sh
pnpm generate
pnpm seed
~~~

### Verification

Stop dev servers and application containers first. Leave PostgreSQL and Redis running. The isolation suite creates a local test database and uses Redis database 13. Use only with synthetic development data. Run at repository root. Browser tests use local Chrome on Mac and Chromium in CI. Allow a new 30-second TOTP interval before repeating the MFA test.

~~~sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm infra
pnpm isolation
pnpm e2e
~~~

## M2 catalogue

See [M2 review and walkthrough](docs/M2.md). Existing M1/M2 checkouts should back up their data, start the database and Redis, run `pnpm migrate`, `pnpm services` and `pnpm generate` at the repository root before `pnpm dev`. Existing staff accounts remain valid.
