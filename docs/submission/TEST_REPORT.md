# Verification record | 27 December 2026

## RC2 verification summary

| Check | Latest local evidence |
|---|---|
| Build, unit and browser | 7/7 targets, 23/23 unit tests and 13/13 Playwright tests in 16.1 s for the browser suite |
| Security regression | Staff login timed out in one earlier run. Reruns passed. Three added browser cases check document policy, access and malformed requests |
| Infrastructure | Worker round trip and all 8 isolation groups passed |
| Clean database | Two synthetic administrators, independent MFA, secure cookie name, permission checks, missing and replayed code denial |
| Restore | Two enrolled accounts, two memberships and two audit records verified after a local PostgreSQL archive restore |
| Local preflight | Configuration tests, lint, type checking, exposure scan and Nginx syntax passed |
| Dependency audit | Four advisories before updates, zero reported afterward across 496 dependencies |

The 13 browser cases include the ten RC1 cases. Do not sum repeated runs. See [launch evidence](../LAUNCH_SECURITY.md) and [the production guide](../../infrastructure/production/README.md). The restore drill requires a disposable database. No hosted run or production certification is claimed.

## Historical RC1 verification

Source baseline a6432b0, macOS host, Node 26.13.1 and pnpm 10.24.0. The release candidate adds generator tooling and two updated browser interactions. Fresh tests used synthetic Compose projects with isolated volumes. See RELEASE_GUIDE.md for preparation. No production endpoints were used.

| Command | Observed result |
|---|---|
| pnpm install --offline --frozen-lockfile | Failed in the first clean directory because a package was absent from that offline store |
| pnpm install --frozen-lockfile | Passed. pnpm reported ignored optional build scripts |
| pnpm migrate, pnpm services, sh packages/db/provision.sh, pnpm seed | Passed against fresh PostgreSQL and Redis |
| pnpm generate | Baseline failed resolving the legacy client. RC switched provider to prisma-client and output to ./generated, then passed |
| pnpm exec prisma validate | Passed before and after generator change. No SQL schema edits |
| pnpm lint --diagnostic-level=warn, pnpm typecheck | Passed |
| pnpm test --no-cache | 23 passed, 0 failed, 0 skipped in five files. 23/23 = 100% for this suite only |
| pnpm build | All 7 Turbo targets succeeded. First export built without cache. Subsequent build had 4 cache hits |
| pnpm infra | Passed catalogue, fit, rates, opening counts, archive, audit scope and worker round-trip |
| pnpm isolation | Eight PASS groups covering stale stock, invoice and overpayment, invite and portal scope, email ownership, replay, outage recovery, backlog and denied cross-service SQL |
| pnpm exec tsx --env-file=.env tests/showroom-db.ts | Passed synthetic transaction and rollback checks |
| node --env-file=.env.identity tests/reviews-db.mjs | Failed on missing local_owner_setup row on bare seed. Passed after setup-admin and enable-owner in the release guide |
| pnpm e2e | Initially 8 passed and 2 failed. Updated tests/portal.spec.ts to open Change vehicle and expect Choose your car. Rerun 10 passed, 0 failed, 0 skipped in 14.2 seconds |
| node tests/home-browser.mjs | Initially failed when web ran alone and no gateway resolved the session. Passed with the built backend and web process, including second smoke run |
| node tests/light-browser.mjs | Passed at 1440, 820, 390, 320. Last case blocks the WebGL module and enables reduced motion |
| node tests/customer-pages.mjs | Chrome passed all four widths. Data, map and profile responses are test fixtures |
| node tests/showroom-browser.mjs chrome --capture | Passed admin, technician and customer scenarios, 14-width admin layout matrix and fixture-backed actions |
| node tests/invoice-browser.mjs and node tests/reviews-browser.mjs | Both returned success on Chrome with test fixtures |
| node tests/spin-browser.mjs | All 8 vehicle cases for both customer and staff printed PASS |
| Built stack with optional features and demo garage | Homepage and readiness URLs for gateway, identity, catalogue, inventory and worker each returned HTTP 200 |

The standalone browser commands require the local web server. Use a synthetic environment and wait for gateway readiness. Run infra, isolation and e2e with app processes stopped. The access suite uses timed MFA. The configured E2E runner owns the app ports. Test fixture responses are not independent evidence of database writes.

Prior QA in docs/M2.5.md and M2.6.md includes Firefox, WebKit, earlier Safari and responsive testing. No new native Safari certification for this release. Browser captures show layouts at specific sizes, not continuous device coverage. No independent penetration test, load test, frame-time profile, live message delivery, external payment or production recovery exercise. No combined pass rate across unlike suites.

## Independent clean directory rerun

The second candidate copy passed all seven build targets, 23 unit tests, infrastructure checks, eight isolation groups and all 10 Playwright tests in the end-to-end suite (17.7 seconds for Playwright). This repeats the earlier cases. It adds no unique tests.
